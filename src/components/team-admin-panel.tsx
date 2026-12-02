"use client";
import PageSkeleton from "@/components/app/page-skeleton";
import { EmptyState } from "@/components/app/empty-state";
import { Users, Mail, Trash2 } from "lucide-react";
import { useToast } from "@/components/app/toast";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { useCallback, useEffect, useState } from "react";

type Member = {
  id: string;
  full_name: string;
  email: string;
  company: string | null;
  role: "admin" | "partner";
  account_status: "active" | "deactivated" | "pending";
  created_at: string;
};
type Invitation = {
  id: string;
  email: string;
  full_name: string;
  company: string | null;
  status: string;
  expires_at: string;
  created_at: string;
};

export default function TeamAdminPanel() {
  const notify = useToast();
  const [deactivateTarget, setDeactivateTarget] = useState<Member | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Member | null>(null);
  const [deleted, setDeleted] = useState<(Member & { deleted_at: string })[]>(
    [],
  );
  const [deletedLoadError, setDeletedLoadError] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<Member | null>(null);
  const [restored, setRestored] = useState<Member | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/team", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load team.");
      setMembers(data.members ?? []);
      setDeleted(data.deleted ?? []);
      setDeletedLoadError(Boolean(data.deletedLoadError));
      setInvitations(data.invitations ?? []);
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not load team.",
        "error",
      );
    } finally {
      setLoading(false);
    }
  }, [notify]);
  useEffect(() => {
    void load();
  }, [load]);
  async function updateMember(
    member: Member,
    change: {
      role?: "admin" | "partner";
      accountStatus?: "active" | "deactivated";
    },
  ) {
    setBusy(member.id);
    try {
      const response = await fetch("/api/team", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: member.id, ...change }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error ?? "Could not update member.");
      setMembers((current) =>
        current.map((item) => (item.id === member.id ? data.member : item)),
      );
      setDeactivateTarget(null);
      notify(`${member.full_name}'s access was updated.`, "success");
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not update member.",
        "error",
      );
    } finally {
      setBusy(null);
    }
  }
  async function deletePartner(member: Member) {
    setBusy(member.id);
    try {
      const response = await fetch("/api/team", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: member.id }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error ?? "Could not delete partner.");
      setMembers((current) => current.filter((item) => item.id !== member.id));
      setInvitations((current) =>
        current.filter(
          (item) => item.email.toLowerCase() !== member.email.toLowerCase(),
        ),
      );
      setDeleteTarget(null);
      void load();
      notify(
        `${member.full_name} was deleted. Workspace history is kept.`,
        "success",
      );
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Could not delete partner.",
        "error",
      );
    } finally {
      setBusy(null);
    }
  }

  const pending = invitations.filter(
    (item) =>
      item.status === "pending" &&
      new Date(item.expires_at).getTime() > Date.now(),
  );
  return (
    <>
      <section className="os-card p-5 md:p-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-semibold">Team members</h2>
            <p className="text-[var(--muted)] mt-1 text-sm">
              Manage admin roles, account access, and partner removal.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void load()}
            className="rounded-lg border px-3 py-2 text-sm"
          >
            Refresh
          </Button>
        </div>
        {loading ? (
          <PageSkeleton variant="table" />
        ) : members.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No team accounts found"
            hint="Invite a partner to add an account to your workspace."
          />
        ) : (
          <div className="overflow-x-auto">
            <table
              role="table"
              className="mobile-table os-table w-full text-left text-sm"
            >
              <thead role="rowgroup">
                <tr role="row" className="border-b text-[var(--muted)]">
                  <th role="columnheader" className="py-3 pr-4">
                    Member
                  </th>
                  <th role="columnheader" className="py-3 pr-4">
                    Company
                  </th>
                  <th role="columnheader" className="py-3 pr-4">
                    Role
                  </th>
                  <th role="columnheader" className="py-3 pr-4">
                    Account
                  </th>
                  <th role="columnheader" className="py-3">
                    Access actions
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {members.map((member) => (
                  <tr
                    role="row"
                    key={member.id}
                    className="border-b last:border-0"
                  >
                    <td role="cell" className="py-3 pr-4">
                      <span className="block font-medium">
                        {member.full_name}
                      </span>
                      <span className="text-[var(--muted)] text-xs">
                        {member.email}
                      </span>
                    </td>
                    <td role="cell" data-label="Company" className="py-3 pr-4">
                      {member.company || "—"}
                    </td>
                    <td role="cell" data-label="Role" className="py-3 pr-4">
                      <span className="rounded-full bg-[var(--canvas)] px-2.5 py-1 text-xs capitalize">
                        {member.role}
                      </span>
                    </td>
                    <td role="cell" data-label="Account" className="py-3 pr-4">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs capitalize ${member.account_status === "active" ? "bg-[var(--success-bg)] text-[var(--green)]" : "bg-[var(--warning-bg)] text-[var(--amber)]"}`}
                      >
                        {member.account_status}
                      </span>
                    </td>
                    <td
                      role="cell"
                      data-label="Access actions"
                      className="py-3"
                    >
                      <div className="flex flex-wrap gap-2">
                        {member.role === "partner" ? (
                          <button
                            disabled={busy === member.id}
                            onClick={() =>
                              void updateMember(member, { role: "admin" })
                            }
                            className="rounded-lg border px-2.5 py-1.5 text-xs disabled:opacity-50"
                          >
                            Make admin
                          </button>
                        ) : (
                          <button
                            disabled={busy === member.id}
                            onClick={() =>
                              void updateMember(member, { role: "partner" })
                            }
                            className="rounded-lg border px-2.5 py-1.5 text-xs disabled:opacity-50"
                          >
                            Make partner
                          </button>
                        )}
                        {member.account_status === "active" ? (
                          <button
                            disabled={busy === member.id}
                            onClick={() => setDeactivateTarget(member)}
                            className="rounded-lg border border-[var(--red)] px-2.5 py-1.5 text-xs text-[var(--red)] disabled:opacity-50"
                          >
                            Deactivate
                          </button>
                        ) : (
                          <button
                            disabled={busy === member.id}
                            onClick={() =>
                              void updateMember(member, {
                                accountStatus: "active",
                              })
                            }
                            className="rounded-lg border border-[var(--green)] px-2.5 py-1.5 text-xs text-[var(--green)] disabled:opacity-50"
                          >
                            Activate
                          </button>
                        )}
                        {member.role === "partner" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy === member.id}
                            onClick={() => setDeleteTarget(member)}
                            className="border-[var(--red)] text-[var(--red)] hover:bg-[var(--danger-bg)]"
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            Delete partner
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="os-card mt-5 p-5 md:p-6">
        <div className="mb-4">
          <h2 className="font-semibold">Pending invitations</h2>
          <p className="text-[var(--muted)] mt-1 text-sm">
            Invitations expire after 48 hours by default.
          </p>
        </div>
        {pending.length === 0 ? (
          <EmptyState
            icon={Mail}
            title="No pending invitations"
            hint="Sent invitations appear here until they expire."
          />
        ) : (
          <div className="overflow-x-auto">
            <table
              role="table"
              className="mobile-table os-table w-full text-left text-sm"
            >
              <thead role="rowgroup">
                <tr role="row" className="border-b text-[var(--muted)]">
                  <th role="columnheader" className="py-3 pr-4">
                    Invitee
                  </th>
                  <th role="columnheader" className="py-3 pr-4">
                    Company
                  </th>
                  <th role="columnheader" className="py-3 pr-4">
                    Sent
                  </th>
                  <th role="columnheader" className="py-3">
                    Expires
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {pending.map((invite) => (
                  <tr
                    role="row"
                    key={invite.id}
                    className="border-b last:border-0"
                  >
                    <td role="cell" className="py-3 pr-4">
                      <span className="block font-medium">
                        {invite.full_name}
                      </span>
                      <span className="text-[var(--muted)] text-xs">
                        {invite.email}
                      </span>
                    </td>
                    <td role="cell" data-label="Company" className="py-3 pr-4">
                      {invite.company || "—"}
                    </td>
                    <td role="cell" data-label="Sent" className="py-3 pr-4">
                      {new Date(invite.created_at).toLocaleDateString("en-PK", {
                        timeZone: "Asia/Karachi",
                      })}
                    </td>
                    <td role="cell" data-label="Expires" className="py-3">
                      {new Date(invite.expires_at).toLocaleString("en-PK", {
                        timeZone: "Asia/Karachi",
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="os-card space-y-3 p-4">
        <h2 className="font-semibold">Deleted partners</h2>
        <p className="text-sm text-[var(--muted)]">
          Restore a partner to reopen their original account and workspace
          history.
        </p>
        {deletedLoadError ? (
          <p role="alert">Could not load deleted partners.</p>
        ) : (
          !deleted.length && <p>No deleted partners.</p>
        )}
        {deleted.map((member) => (
          <div
            key={member.id}
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
          >
            <span>
              {member.full_name}
              <br />
              <small>
                {member.email} · Deleted{" "}
                {new Date(member.deleted_at).toLocaleDateString()}
              </small>
            </span>
            <Button
              variant="outline"
              disabled={!!busy}
              onClick={() => setRestoreTarget(member)}
            >
              Restore
            </Button>
          </div>
        ))}
        {restored && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="status">
              {restored.full_name} can sign in again using their original Google
              account.
            </p>
            <Button
              variant="outline"
              disabled={!!busy}
              onClick={async () => {
                setBusy(restored.id);
                try {
                  const response = await fetch("/api/invitations", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      name: restored.full_name,
                      email: restored.email,
                      company: restored.company || undefined,
                      restoredUserId: restored.id,
                    }),
                  });
                  const data = await response.json();
                  if (!response.ok) throw new Error(data.error);
                  setRestored(null);
                  notify("Fresh invitation sent.");
                  void load();
                } catch (error) {
                  notify(
                    error instanceof Error
                      ? error.message
                      : "Could not send invitation.",
                    "error",
                  );
                } finally {
                  setBusy(null);
                }
              }}
            >
              Send fresh invitation
            </Button>
          </div>
        )}
      </section>
      {restoreTarget && (
        <ConfirmDialog
          open
          title={`Restore ${restoreTarget.full_name}?`}
          description="This will reactivate the original partner account and reopen existing workspaces, requests, and chats. You can send a fresh invitation separately."
          confirmLabel="Restore partner"
          busy={busy === restoreTarget.id}
          onCancel={() => setRestoreTarget(null)}
          onConfirm={async () => {
            const member = restoreTarget;
            setBusy(member.id);
            try {
              const response = await fetch("/api/team/restore", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ userId: member.id }),
              });
              const data = await response.json();
              if (!response.ok) throw new Error(data.error);
              setRestoreTarget(null);
              setRestored(member);
              notify(
                data.restored
                  ? "Partner restored."
                  : "Partner is already active.",
              );
              void load();
            } catch (error) {
              notify(
                error instanceof Error
                  ? error.message
                  : "Could not restore partner.",
                "error",
              );
            } finally {
              setBusy(null);
            }
          }}
        />
      )}
      {deleteTarget && (
        <ConfirmDialog
          open
          title={`Delete ${deleteTarget.full_name}?`}
          description="This revokes the partner’s access, cancels pending invitations, and removes them from partner lists. Requests and conversation history are kept."
          confirmLabel="Delete partner"
          busy={busy === deleteTarget.id}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void deletePartner(deleteTarget)}
        />
      )}
      {deactivateTarget && (
        <ConfirmDialog
          open
          title={`Deactivate ${deactivateTarget.full_name}?`}
          description="This removes the member’s access until their account is activated again."
          confirmLabel="Deactivate account"
          busy={busy === deactivateTarget.id}
          onCancel={() => setDeactivateTarget(null)}
          onConfirm={() =>
            void updateMember(deactivateTarget, {
              accountStatus: "deactivated",
            })
          }
        />
      )}
    </>
  );
}
