import { z } from "zod";
import { requireUser } from "@/server/auth";
import { getProfile } from "@/server/profile";
import MessagesWorkspace from "@/components/messages-workspace";

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ request?: string; contact?: string }>;
}) {
  const [{ request, contact }, user] = await Promise.all([
    searchParams,
    requireUser(),
  ]);
  const profile = await getProfile(user.id);
  const contactId = z.string().uuid().safeParse(contact).data;
  return (
    <MessagesWorkspace
      key={request ?? contactId ?? "direct"}
      contactId={contactId}
      requestId={request}
      assignedPartner={profile?.role === "partner" && !profile.private_directory}
    />
  );
}
