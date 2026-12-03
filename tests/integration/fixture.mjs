import http from "node:http";
import { randomUUID } from "node:crypto";
export const userId = "38d2e250-84d9-4a33-b543-bb8fde3773fc";
export const partnerId = "8c5f7751-83c9-42d6-b1c7-3e1bbb1bf17f";
export const workspaceId = "adc1d3ac-44ef-442e-949e-fdd5a30e44a5";
export const requestId = "91e40aef-cb87-4db8-a9a5-b79839015227";
export const draftId = "56ca989b-3d24-4cef-8f3a-9a19eb9a5854";
const now = new Date().toISOString();
const user = {
  id: userId,
  aud: "authenticated",
  role: "authenticated",
  email: "admin@example.com",
  email_confirmed_at: now,
  confirmed_at: now,
  created_at: now,
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  identities: [],
};
const profile = {
  id: userId,
  email: user.email,
  full_name: "Test Admin",
  role: "admin",
  account_status: "active",
  last_partnership_id: workspaceId,
  deleted_at: null,
  avatar_url: null,
  connection_code: "688a7204-5ed7-446c-919f-4e1d8bbe962e",
  private_directory: false,
};
const pair = {
  id: workspaceId,
  name: "Test Workspace",
  counterpart_name: "Test Partner",
  sent: 1,
  received: 0,
  unread: 0,
  sent_pending: 1,
  sent_live: 0,
  sent_cancelled: 0,
  received_pending: 0,
  received_live: 0,
  received_cancelled: 0,
  user_a_id: userId,
  user_b_id: partnerId,
  workspace_private: false,
};
const row = {
  id: requestId,
  request_code: 1,
  partner_request_number: 1,
  partnership_id: workspaceId,
  partner_id: partnerId,
  sender_id: userId,
  receiver_id: partnerId,
  placement_page_url: "https://publisher.example/article",
  anchor_text: "editorial guide",
  target_link: "https://example.com/guide",
  request_type: "link_insertion",
  status: "new_request",
  first_viewed_at: null,
  deadline_at: new Date(Date.now() + 3600000).toISOString(),
  was_overdue: false,
  created_at: now,
  updated_at: now,
  instructions:
    "Original Content:\nA test publisher describes how to pick reliable sources.\nEdited Content:\nA test publisher describes how to pick reliable sources, including this editorial guide.",
  sender: { full_name: "Test Admin" },
  receiver: { full_name: "Test Partner" },
  link_health: null,
};
const settings = {
  ai_default_provider: "openai",
  ai_monthly_request_cap: 300,
  ai_enabled: true,
  ai_custom_instructions: "",
  workspace_automation: {
    staleEnabled: false,
    staleDays: 7,
    warningLead: 2,
    statementsEnabled: false,
  },
};
let drafts = [],
  usage = [],
  tokens = [];
let backupClaimed = false;
let requestShare;
const jwt = {
  aal: "aal1",
  aud: "authenticated",
  sub: userId,
  role: "authenticated",
  exp: Math.floor(Date.now() / 1000) + 7200,
  email: user.email,
  session_id: randomUUID(),
};
const encode = (item) =>
  Buffer.from(JSON.stringify(item)).toString("base64url");
const session = {
  access_token:
    encode({ alg: "HS256", typ: "JWT" }) + "." + encode(jwt) + ".fixture",
  refresh_token: "fixture-refresh",
  token_type: "bearer",
  user,
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
};
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://127.0.0.1:54321");
  const raw = await Array.fromAsync(req);
  const body =
    raw.length && String(req.headers["content-type"]).includes("json")
      ? JSON.parse(Buffer.concat(raw).toString())
      : null;
  const accept = String(req.headers.accept ?? "");
  res.setHeader("content-type", "application/json");
  res.setHeader("access-control-allow-origin", "*");
  const send = (data, status = 200) => {
    res.writeHead(status);
    res.end(req.method === "HEAD" ? "" : JSON.stringify(data));
  };
  const rows = (data) =>
    send(accept.includes("object+json") ? (data[0] ?? null) : data);
  const f = (name) => u.searchParams.get(name)?.replace(/^eq\./, "");
  const rest = u.pathname.replace("/rest/v1/", "");
  if (u.pathname === "/auth/v1/token") return send(session);
  if (u.pathname === "/auth/v1/user")
    return req.method === "PUT" ? send({ ...user, ...body }) : send(user);
  if (u.pathname === "/auth/v1/recover") return send({});
  if (u.pathname === "/auth/v1/logout") return send({}, 204);
  if (u.pathname.startsWith("/storage/v1/"))
    return send({ Key: "test", signedURL: "/signed" });
  if (rest === "rpc/create_collabio_exchange_requests")
    return send(
      (body?.p_requests ?? []).map((item, index) => ({
        id: randomUUID(),
        partner_request_number: 2 + index,
        request_code: 2 + index,
        deadline_at: row.deadline_at,
        deal_id: null,
        anchor_text: item.anchor_text,
      })),
    );
  if (rest === "link_checker_runs" && req.method === "POST")
    return rows([{ id: randomUUID() }]);
  if (rest === "rpc/collabio_request_choices")
    return send(body?.p_viewer === userId ? [pair] : []);
  if (rest === "rpc/collabio_rate_limit") return send(true);
  if (rest === "rpc/collabio_reserve_ai_use") {
    if (
      body.p_user !== userId ||
      usage.length >= settings.ai_monthly_request_cap
    )
      return send(null);
    const id = randomUUID();
    usage.push({ id });
    return send(id);
  }
  if (rest === "rpc/collabio_dashboard_request_totals")
    return send([
      {
        partnership_id: workspaceId,
        total: 1,
        received: 0,
        sent: 1,
        overdue: 0,
        awaiting_review: 0,
      },
    ]);
  if (rest === "rpc/collabio_dashboard_today")
    return send({
      waiting: 1,
      deadlineToday: 1,
      linksChanged: 1,
      unreadChats: 1,
    });
  if (rest === "rpc/collabio_claim_backup") {
    if (backupClaimed) return send(false);
    backupClaimed = true;
    return send(true);
  }
  if (rest.startsWith("rpc/")) return send([]);
  if (rest === "profiles") {
    const candidates = [
      profile,
      {
        ...profile,
        id: partnerId,
        full_name: "Test Partner",
        role: "partner",
        email: "partner@example.com",
        connection_code: "6d087b98-d24e-4050-b73c-a44882a67f13",
      },
    ];
    return rows(
      candidates
        .filter(
          (p) => !f("id") || f("id").startsWith("in.") || f("id") === p.id,
        )
        .filter((p) => !f("role") || p.role === f("role"))
        .filter((p) => !f("connection_code") || p.connection_code === f("connection_code")),
    );
  }
  if (rest === "collabio_request_shares") {
    if (req.method === "POST") requestShare = body;
    if (req.method === "DELETE") requestShare = undefined;
    return rows(requestShare && (!f("token_hash") || f("token_hash") === requestShare.token_hash) ? [requestShare] : []);
  }
  if (rest === "requests") {
    if (req.method === "PATCH") {
      Object.assign(row, body);
      return rows([row]);
    }
    if (req.method === "HEAD") {
      res.setHeader("content-range", "0-0/1");
      return send([]);
    }
    const filtered =
      (!f("receiver_id") || f("receiver_id") === row.receiver_id) &&
      (!f("sender_id") || f("sender_id") === row.sender_id) &&
      (!f("id") || f("id") === row.id);
    return rows(filtered ? [row] : []);
  }
  if (rest === "listed_partnerships" || rest === "partnerships")
    return rows([pair]);
  if (rest === "app_settings")
    return rows(
      Object.entries(settings)
        .filter(
          ([key]) =>
            !f("key") || f("key").startsWith("in.") || f("key") === key,
        )
        .map(([key, value]) => ({ key, value })),
    );
  if (rest === "ai_usage") {
    if (req.method === "HEAD")
      res.setHeader("content-range", "*/" + usage.length);
    return rows(usage);
  }
  if (rest === "ai_request_drafts") {
    if (req.method === "POST") {
      const item = { id: draftId, status: "draft", chosen_index: 0, ...body };
      drafts = [item];
      return rows([item]);
    }
    if (req.method === "DELETE") {
      drafts = [];
      return rows([]);
    }
    const list = drafts.filter(
      (d) =>
        (!f("id") || f("id") === d.id) &&
        (!f("user_id") || f("user_id") === d.user_id),
    );
    if (req.method === "PATCH") list.forEach((d) => Object.assign(d, body));
    return rows(list);
  }
  if (rest === "extension_tokens") {
    if (req.method === "POST") {
      tokens.push({
        id: randomUUID(),
        created_at: now,
        revoked_at: null,
        ...body,
      });
      return rows(tokens);
    }
    const list = tokens.filter(
      (t) =>
        (!f("id") || f("id") === t.id) &&
        (!f("token_hash") || f("token_hash") === t.token_hash) &&
        (!f("user_id") || f("user_id") === t.user_id) &&
        (!f("revoked_at") || !t.revoked_at),
    );
    if (req.method === "PATCH") list.forEach((t) => Object.assign(t, body));
    return rows(list);
  }
  if (req.method === "HEAD") res.setHeader("content-range", "*/0");
  return rows([]);
});
if (process.argv[1]?.endsWith("fixture.mjs"))
  server.listen(54321, "127.0.0.1", () =>
    console.log("Supabase fixture listening"),
  );
