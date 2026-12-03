import { flushPush } from "@/server/web-push";
import { reportWorkflowError } from "@/server/workflow-errors";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  chatBucket,
  createChatUpload,
  verifyChatUpload,
  maxChatFile,
} from "@/server/chat-files";
import { errorCode, limited } from "@/server/workflow-access";
import { deliverRequestChatEmails } from "@/lib/chat-email-jobs";

const uuid = z.string().uuid();
const kinds = z.enum(["request", "direct"]);
const cursorSchema = z.object({
  at: z.string().datetime({ offset: true }),
  id: uuid,
});
const threadSchema = z.object({ kind: kinds, threadId: uuid });
const messageInput = threadSchema.extend({
  action: z.literal("send"),
  id: uuid,
  body: z.string().trim().max(5000),
  reply: uuid.optional(),
  upload: uuid.optional(),
});
const readInput = threadSchema.extend({
  action: z.enum(["read", "delivered"]),
  id: uuid,
});
const edit = threadSchema.extend({
  action: z.literal("edit"),
  id: uuid,
  body: z.string().trim().min(1).max(5000),
});
const remove = threadSchema.extend({ action: z.literal("delete"), id: uuid });
const react = threadSchema.extend({
  action: z.literal("react"),
  id: uuid,
  emoji: z
    .string()
    .min(1)
    .max(16)
    .refine((value) =>
      new RegExp(
        "^[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\p{Emoji_Modifier}\\u200D\\uFE0F]+$",
        "u",
      ).test(value),
    ),
});
const upload = threadSchema.extend({
  action: z.literal("upload"),
  name: z.string().min(1).max(250),
  mime: z.string().max(120),
  size: z.number().int().min(1).max(maxChatFile),
});
const download = threadSchema.extend({
  action: z.literal("download"),
  id: uuid,
  attachment: uuid,
  inline: z.boolean().optional(),
});
const unreadInput = z.object({
  action: z.literal("unread"),
  ids: z.array(uuid).max(500),
});
const writeInput = z.discriminatedUnion("action", [
  messageInput,
  readInput,
  unreadInput,
  edit,
  remove,
  react,
  upload,
  download,
]);
const fields =
  "id,author_id,body,created_at,reply_to_id,delivered_at,read_at,edited_at,deleted_at";
const directFields = `${fields},author:profiles!direct_chat_messages_author_id_fkey(full_name,avatar_url)`;
const requestFields = `${fields},author:profiles!request_comments_author_id_fkey(full_name,avatar_url)`;
const pageSize = 40;

class ChatError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function context() {
  const auth = await createClient();
  const {
    data: { user },
  } = await getAuthUser(auth);
  if (!user) throw new ChatError("Sign in to continue.", 401);
  const { data: profile, error } = await auth
    .from("profiles")
    .select("role,account_status,full_name,avatar_url,private_directory")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  if (profile?.account_status !== "active")
    throw new ChatError("Active account required.", 403);
  return { auth, db: createAdminClient(), user, profile };
}

type Context = Awaited<ReturnType<typeof context>>;
type Thread = z.infer<typeof threadSchema>;

async function assignedAdmin(db: Context["db"]) {
  const configured = process.env.CHAT_ADMIN_USER_ID?.trim();
  if (configured && !uuid.safeParse(configured).success) return null;
  let query = db
    .from("profiles")
    .select("id,full_name,avatar_url")
    .eq("role", "admin")
    .eq("account_status", "active");
  if (configured) query = query.eq("id", configured);
  const { data, error } = await query.limit(2);
  if (error) throw error;
  return data?.length === 1 ? data[0] : null;
}

async function hasDirectWorkspace(db: Context["db"], adminId: string, partnerId: string) {
  const { data, error } = await db
    .from("listed_partnerships")
    .select("id")
    .or(`and(user_a_id.eq.${adminId},user_b_id.eq.${partnerId}),and(user_a_id.eq.${partnerId},user_b_id.eq.${adminId})`)
    .limit(1);
  if (error) throw error;
  return !!data?.length;
}

async function directAccess(ctx: Context, peerId: string) {
  const admin = await assignedAdmin(ctx.db);
  if (!admin) throw new ChatError("Direct chat needs an assigned admin.", 409);
  if (
    ctx.profile.role === "partner" &&
    (peerId === admin.id || peerId === "assigned") &&
    (!ctx.profile.private_directory || await hasDirectWorkspace(ctx.db, admin.id, ctx.user.id))
  ) {
    return {
      adminId: admin.id as string,
      partnerId: ctx.user.id,
      peerName: admin.full_name as string,
      avatar_url: admin.avatar_url,
    };
  }
  if (ctx.user.id === admin.id) {
    const { data: partner, error } = await ctx.db
      .from("profiles")
      .select("id,full_name,avatar_url,private_directory")
      .eq("id", peerId)
      .eq("role", "partner")
      .eq("account_status", "active")
      .maybeSingle();
    if (error) throw error;
    if (partner && (!partner.private_directory || await hasDirectWorkspace(ctx.db, admin.id, partner.id)))
      return {
        adminId: admin.id as string,
        partnerId: partner.id as string,
        peerName: partner.full_name as string,
        avatar_url: partner.avatar_url,
      };
  }
  throw new ChatError("Conversation unavailable.", 404);
}

async function requestAccess(ctx: Context, requestId: string, write = false) {
  // This read uses the signed-in session. The existing request RLS limits it to
  // authorized workspaces before the service client touches any comment data.
  const request = ctx.auth
    .from("requests")
    .select(
      "id,request_code:partner_request_number,placement_page_url,anchor_text,target_link,request_type,status,document_url,attachment_name,live_url,sender_id,receiver_id,partner_id",
    )
    .eq("id", requestId)
    .maybeSingle();
  const permissions =
    ctx.profile.role === "admin"
      ? Promise.resolve(null)
      : ctx.auth
          .from("partner_permissions")
          .select("add_comments,update_request_status")
          .eq("partner_id", ctx.user.id)
          .maybeSingle();
  const [{ data: row, error }, permissionResult] = await Promise.all([
    request,
    permissions,
  ]);
  if (error) throw error;
  if (!row) throw new ChatError("Conversation unavailable.", 404);
  if (ctx.profile.role === "admin")
    return { row, canWrite: true, canUpdateStatus: true };
  if (permissionResult?.error) throw permissionResult.error;
  const permission = permissionResult?.data;
  const canWrite = permission?.add_comments !== false;
  if (write && !canWrite)
    throw new ChatError("Your admin has disabled comments.", 403);
  return {
    row,
    canWrite,
    canUpdateStatus: permission?.update_request_status === true,
  };
}

async function threadQuery(ctx: Context, thread: Thread) {
  if (thread.kind === "direct") {
    const pair = await directAccess(ctx, thread.threadId);
    return {
      query: ctx.db
        .from("direct_chat_messages")
        .select(directFields)
        .eq("admin_id", pair.adminId)
        .eq("partner_id", pair.partnerId),
      details: {
        threadId:
          ctx.profile.role === "partner" ? pair.adminId : pair.partnerId,
        adminId: pair.adminId,
        partnerId: pair.partnerId,
        title: pair.peerName,
        avatar_url: pair.avatar_url,
        peerId: pair.adminId === ctx.user.id ? pair.partnerId : pair.adminId,
        topic: `collabio:direct:${pair.adminId}:${pair.partnerId}`,
        canWrite: true,
      },
    };
  }
  const access = await requestAccess(ctx, thread.threadId);
  return {
    query: ctx.db
      .from("request_comments")
      .select(requestFields)
      .eq("request_id", thread.threadId),
    details: {
      request: access.row,
      topic: `collabio:request:${thread.threadId}`,
      peerId:
        access.row.sender_id === ctx.user.id
          ? access.row.receiver_id
          : access.row.receiver_id === ctx.user.id
            ? access.row.sender_id
            : access.row.partner_id,
      canWrite: access.canWrite,
      canUpdateStatus: access.canUpdateStatus,
    },
  };
}

async function chatMetadata(ctx: Context, kind: Thread["kind"], ids: string[]) {
  if (!ids.length) return { reactions: [], attachments: [] };
  const [reactions, attachments] = await Promise.all([
    ctx.db
      .from("message_reactions")
      .select("message_id,user_id,emoji")
      .eq("message_kind", kind)
      .eq("active", true)
      .in("message_id", ids),
    ctx.db
      .from("message_attachments")
      .select("id,message_id,original_name,mime_type,size_bytes")
      .eq("message_kind", kind)
      .in("message_id", ids),
  ]);
  if (reactions.error || attachments.error)
    throw reactions.error ?? attachments.error;
  return {
    reactions: reactions.data ?? [],
    attachments: attachments.data ?? [],
  };
}

async function peerStatus(ctx: Context, peerId: string) {
  const { data, error } = await ctx.db
    .from("collabio_user_preferences")
    .select("user_id,hide_last_seen,timezone")
    .in("user_id", [ctx.user.id, peerId]);
  if (error) throw error;
  const mine = data?.find((item) => item.user_id === ctx.user.id);
  const theirs = data?.find((item) => item.user_id === peerId);
  if (mine?.hide_last_seen || theirs?.hide_last_seen)
    return {
      canShowPresence: false,
      lastSeenAt: null,
      timezone: mine?.timezone ?? "Asia/Karachi",
    };
  const { data: presence } = await ctx.db
    .from("collabio_chat_presence")
    .select("last_seen_at")
    .eq("user_id", peerId)
    .maybeSingle();
  return {
    canShowPresence: true,
    lastSeenAt: presence?.last_seen_at ?? null,
    timezone: mine?.timezone ?? "Asia/Karachi",
  };
}

function failure(caught: unknown) {
  if (caught instanceof ChatError)
    return NextResponse.json(
      { error: caught.message },
      { status: caught.status },
    );
  console.error("Chat request failed", errorCode(caught));
  after(() => reportWorkflowError("/api/chats", caught));
  return NextResponse.json(
    { error: "Chat is unavailable. Please try again." },
    { status: 500 },
  );
}

export async function GET(request: Request) {
  try {
    const ctx = await context();
    const params = new URL(request.url).searchParams;
    if (params.get("mode") === "contacts") {
      const admin = await assignedAdmin(ctx.db);
      if (!admin)
        throw new ChatError("Direct chat needs an assigned admin.", 409);
      if (ctx.profile.role === "partner") {
        if (ctx.profile.private_directory && !(await hasDirectWorkspace(ctx.db, admin.id, ctx.user.id)))
          return NextResponse.json({ contacts: [], isAdmin: false });
        const { data: position, error: positionError } = await ctx.db
          .from("chat_read_positions")
          .select("up_to_at,up_to_id")
          .eq("reader_id", ctx.user.id)
          .eq("kind", "direct")
          .eq("thread_id", admin.id)
          .maybeSingle();
        if (positionError) throw positionError;
        const incoming = ctx.db
          .from("direct_chat_messages")
          .select("id", { count: "exact", head: true })
          .eq("admin_id", admin.id)
          .eq("partner_id", ctx.user.id)
          .eq("author_id", admin.id);
        if (position)
          incoming.or(
            `created_at.gt.${position.up_to_at},and(created_at.eq.${position.up_to_at},id.gt.${position.up_to_id})`,
          );
        const { count, error: countError } = await incoming;
        if (countError) throw countError;
        return NextResponse.json({
          contacts: [
            {
              id: admin.id,
              name: admin.full_name,
              avatar_url: admin.avatar_url,
              unread: count ?? 0,
            },
          ],
          isAdmin: false,
        });
      }
      if (ctx.user.id !== admin.id)
        throw new ChatError(
          "Direct chats are available to the assigned admin.",
          403,
        );
      const { data, error } = await ctx.db
        .rpc("collabio_chat_contacts", { p_admin: admin.id })
        .limit(1000);
      if (error) throw error;
      return NextResponse.json({ contacts: data ?? [], isAdmin: true });
    }

    const directAssigned =
      params.get("kind") === "direct" && params.get("threadId") === "assigned";
    const parsedThread = threadSchema.safeParse({
      kind: params.get("kind"),
      threadId: params.get("threadId"),
    });
    if (directAssigned && ctx.profile.role !== "partner")
      throw new ChatError("Choose a partner to open a direct chat.", 403);
    const thread = directAssigned
      ? { kind: "direct" as const, threadId: "assigned" }
      : parsedThread.data;
    if (!thread) throw new ChatError("Choose a conversation.", 400);
    const wantsOlder = params.has("beforeAt") || params.has("beforeId");
    const before = cursorSchema.safeParse({
      at: params.get("beforeAt"),
      id: params.get("beforeId"),
    });
    const wantsNewer = params.has("afterAt") || params.has("afterId");
    const newer = cursorSchema.safeParse({
      at: params.get("afterAt"),
      id: params.get("afterId"),
    });
    if (
      (wantsOlder && !before.success) ||
      (wantsNewer && !newer.success) ||
      (wantsOlder && wantsNewer)
    )
      throw new ChatError("Invalid message cursor.", 400);
    const { query, details } = await threadQuery(ctx, thread);
    const single = params.get("message");
    if (single) {
      if (!uuid.safeParse(single).success)
        throw new ChatError("Invalid message.", 400);
      query.eq("id", single);
    }
    if (before.success) {
      const { at, id } = before.data;
      query.or(`created_at.lt.${at},and(created_at.eq.${at},id.lt.${id})`);
    }
    if (newer.success) {
      const { at, id } = newer.data;
      query.or(`created_at.gt.${at},and(created_at.eq.${at},id.gt.${id})`);
    }
    const { data, error } = await query
      .order("created_at", { ascending: wantsNewer })
      .order("id", { ascending: wantsNewer })
      .limit(pageSize + 1);
    if (error) throw error;
    const rows = data ?? [];
    const [meta, status, registration, readMarker] = await Promise.all([
      chatMetadata(
        ctx,
        thread.kind,
        rows.filter((row) => !row.deleted_at).map((row) => row.id),
      ),
      peerStatus(ctx, details.peerId),
      thread.kind === "direct" &&
      !wantsOlder &&
      !wantsNewer &&
      !single &&
      details.adminId &&
      details.partnerId
        ? ctx.db
            .from("collabio_direct_topics")
            .upsert(
              { admin_id: details.adminId, partner_id: details.partnerId },
              { ignoreDuplicates: true },
            )
        : Promise.resolve(null),
      !wantsOlder && !wantsNewer && !single
        ? ctx.db
            .from("chat_read_positions")
            .select("up_to_at,up_to_id")
            .eq("reader_id", ctx.user.id)
            .eq("kind", thread.kind)
            .eq("thread_id", details.threadId ?? thread.threadId)
            .maybeSingle()
        : Promise.resolve(null),
    ]);
    if (registration?.error) throw registration.error;
    const read = readMarker?.data;
    const firstUnread =
      readMarker &&
      rows
        .slice(0, pageSize)
        .reverse()
        .find(
          (message) =>
            !message.deleted_at &&
            message.author_id !== ctx.user.id &&
            (!read ||
              Date.parse(message.created_at) > Date.parse(read.up_to_at) ||
              (Date.parse(message.created_at) === Date.parse(read.up_to_at) &&
                message.id > read.up_to_id)),
        );
    const decorated = rows.map((row) => ({
      ...row,
      attachments: meta.attachments.filter(
        (entry) => entry.message_id === row.id,
      ),
      reactions: meta.reactions.filter((entry) => entry.message_id === row.id),
    }));
    return NextResponse.json({
      ...status,
      ...details,
      ...(firstUnread ? { firstUnreadId: firstUnread.id } : {}),
      messages: wantsNewer
        ? decorated.slice(0, pageSize)
        : decorated.slice(0, pageSize).reverse(),
      hasOlder: !wantsNewer && rows.length > pageSize,
      ...(wantsNewer ? { hasNewer: rows.length > pageSize } : {}),
      userId: ctx.user.id,
    });
  } catch (caught) {
    return failure(caught);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await context();
    const parsed = writeInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      throw new ChatError("Enter a valid chat action or message.", 400);
    const data = parsed.data;
    if (data.action === "unread") {
      const { data: counts, error } = await ctx.db.rpc("request_chat_unread", {
        p_reader: ctx.user.id,
        p_requests: data.ids,
      });
      if (error) throw error;
      return NextResponse.json({ counts: counts ?? [] });
    }
    const { query, details } = await threadQuery(ctx, data);
    const db = ctx.db;
    const requestThread = data.kind === "request";
    const table = requestThread ? "request_comments" : "direct_chat_messages";
    const key = requestThread
      ? `request/${data.threadId}`
      : `direct/${details.adminId}/${details.partnerId}`;
    if (data.action === "upload") {
      if (!details.canWrite)
        throw new ChatError("You cannot send files here.", 403);
      if (await limited(db, `chat-files:${ctx.user.id}`, 3600, 25))
        throw new ChatError("Upload limit reached.", 429);
      const ticket = await createChatUpload(db, {
        owner: ctx.user.id,
        thread: key,
        name: data.name,
        mime: data.mime,
        size: data.size,
      });
      if (!ticket)
        throw new ChatError("Choose an allowed file of up to 10 MB.", 400);
      return NextResponse.json(ticket);
    }
    if (data.action === "send") {
      if (!details.canWrite)
        throw new ChatError("You cannot send messages here.", 403);
      if (!data.body && !data.upload)
        throw new ChatError("Enter a message or attach a file.", 400);
      if (
        data.upload &&
        !(await verifyChatUpload(db, data.upload, ctx.user.id, key, data.id))
      )
        throw new ChatError("The uploaded file is invalid or incomplete.", 400);
      const { data: saved, error } = await db.rpc("collabio_save_chat", {
        p_id: data.id,
        p_author: ctx.user.id,
        p_kind: data.kind,
        p_request: requestThread ? data.threadId : null,
        p_admin: details.adminId ?? null,
        p_partner: details.partnerId ?? null,
        p_body: data.body || "[Attachment]",
        p_reply: data.reply ?? null,
        p_upload: data.upload ?? null,
      });
      if (error) throw error;
      after(() =>
        flushPush(
          db,
          (requestThread ? "request_comments:" : "direct_chat_messages:") +
            saved.id,
        ).catch(() => {}),
      );
      const meta = await chatMetadata(ctx, data.kind, [saved.id]);
      if (requestThread)
        after(() =>
          deliverRequestChatEmails(data.id).catch(() =>
            console.error("Chat email job failed"),
          ),
        );
      return NextResponse.json(
        {
          message: {
            ...saved,
            ...meta,
            author: {
              full_name: ctx.profile.full_name,
              avatar_url: ctx.profile.avatar_url,
            },
          },
          userId: ctx.user.id,
        },
        { status: 201 },
      );
    }
    const { data: message, error } = await query
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw error;
    if (!message) throw new ChatError("Message unavailable.", 404);
    if (data.action === "download") {
      if (message.deleted_at)
        throw new ChatError("Attachment unavailable.", 404);
      const { data: file, error: fileError } = await db
        .from("message_attachments")
        .select("storage_path,original_name,mime_type")
        .eq("id", data.attachment)
        .eq("message_kind", data.kind)
        .eq("message_id", data.id)
        .maybeSingle();
      if (fileError) throw fileError;
      if (!file) throw new ChatError("Attachment unavailable.", 404);
      const bucket = db.storage.from(chatBucket);
      const { data: signed, error: signError } = await bucket.createSignedUrl(
        file.storage_path,
        60,
        data.inline && file.mime_type.startsWith("image/")
          ? {}
          : { download: file.original_name },
      );
      if (signError) throw signError;
      return NextResponse.json(
        { url: signed.signedUrl },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (data.action === "read" || data.action === "delivered") {
      if (data.action === "read") {
        const { error: readError } = await db.rpc(
          "advance_chat_read_position",
          {
            p_reader: ctx.user.id,
            p_kind: data.kind,
            p_thread: data.threadId,
            p_at: message.created_at,
            p_id: message.id,
          },
        );
        if (readError) throw readError;
      }
      if (
        requestThread &&
        ![details.request?.sender_id, details.request?.receiver_id].includes(
          ctx.user.id,
        )
      ) {
        return NextResponse.json({ success: true });
      }
      let receipt = db
        .from(table)
        .update({
          [data.action === "read" ? "read_at" : "delivered_at"]:
            new Date().toISOString(),
        })
        .neq("author_id", ctx.user.id)
        .is(data.action === "read" ? "read_at" : "delivered_at", null)
        .or(
          `created_at.lt.${message.created_at},and(created_at.eq.${message.created_at},id.lte.${message.id})`,
        );
      receipt = requestThread
        ? receipt.eq("request_id", data.threadId)
        : receipt
            .eq("admin_id", details.adminId)
            .eq("partner_id", details.partnerId);
      const updated = await receipt;
      if (updated.error) throw updated.error;
      return NextResponse.json({ success: true });
    }
    if (!details.canWrite || message.deleted_at)
      throw new ChatError("This message cannot be changed.", 403);
    if (data.action === "react") {
      const { data: current, error: reactionError } = await db
        .from("message_reactions")
        .select("emoji,active")
        .eq("message_id", data.id)
        .eq("message_kind", data.kind)
        .eq("user_id", ctx.user.id)
        .maybeSingle();
      if (reactionError) throw reactionError;
      const active = !(current?.active && current.emoji === data.emoji);
      const { error: changeError } = await db.from("message_reactions").upsert(
        {
          message_id: data.id,
          message_kind: data.kind,
          user_id: ctx.user.id,
          emoji: data.emoji,
          active,
        },
        { onConflict: "message_kind,message_id,user_id" },
      );
      if (changeError) throw changeError;
      return NextResponse.json(await chatMetadata(ctx, data.kind, [data.id]));
    }
    if (message.author_id !== ctx.user.id)
      throw new ChatError("Only the author can change this message.", 403);
    if (data.action !== "edit" && data.action !== "delete")
      throw new ChatError("Invalid action.", 400);
    const now = new Date().toISOString();
    const patch =
      data.action === "edit"
        ? { body: data.body, edited_at: now }
        : { body: "[Deleted]", deleted_at: now };
    const { error: changeError } = await db
      .from(table)
      .update(patch)
      .eq("id", data.id)
      .eq("author_id", ctx.user.id)
      .is("deleted_at", null);
    if (changeError) throw changeError;
    return NextResponse.json({ success: true });
  } catch (caught) {
    return failure(caught);
  }
}
