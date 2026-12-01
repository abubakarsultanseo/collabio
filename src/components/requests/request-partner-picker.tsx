"use client";

import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Avatar } from "@/components/app/avatar";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { Workspace } from "./request-list-cache";

function PartnerLabel({ partner }: { partner: Workspace }) {
  const name = partner.counterpart_name ?? partner.name;
  return (
    <>
      <Avatar name={name} url={partner.avatar_url} className="size-6" />
      <span className="truncate">{name}</span>
      {!!partner.unread && (
        <span
          aria-label={`${partner.unread} unread requests`}
          className="rounded-full bg-[var(--canvas)] px-1.5 text-xs text-[var(--text)]"
        >
          {partner.unread}
        </span>
      )}
    </>
  );
}

export function RequestPartnerPicker({
  partners,
  selected,
  onSelect,
}: {
  partners: Workspace[];
  selected?: Workspace;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const matches = partners.filter((partner) =>
    (partner.counterpart_name ?? partner.name)
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  if (!partners.length)
    return <p className="text-sm text-[var(--muted)]">No partner workspaces</p>;
  if (partners.length === 1) {
    return (
      <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
        <PartnerLabel partner={partners[0]} />
      </div>
    );
  }
  if (partners.length <= 6) {
    return (
      <div
        role="group"
        aria-label="Partner"
        className="flex min-w-0 gap-2 overflow-x-auto p-1 sm:flex-wrap sm:overflow-visible"
      >
        {partners.map((partner) => (
          <Button
            key={partner.id}
            type="button"
            size="sm"
            variant="outline"
            aria-pressed={selected?.id === partner.id}
            onClick={() => onSelect(partner.id)}
            className={cn(
              "max-w-56 shrink-0 rounded-full",
              selected?.id === partner.id &&
                "border-transparent bg-[var(--brand-soft)] text-[var(--brand-dark)] hover:bg-[var(--brand-soft)]",
            )}
          >
            <PartnerLabel partner={partner} />
          </Button>
        ))}
      </div>
    );
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) setSearch("");
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="max-w-full min-w-0"
          aria-label={
            selected
              ? `Partner: ${selected.counterpart_name ?? selected.name}`
              : "Choose a partner"
          }
        >
          {selected ? <PartnerLabel partner={selected} /> : "Choose a partner"}
          <ChevronDown size={15} className="shrink-0" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Choose a partner"
        description="Search your partner workspaces."
        initialFocus={input}
      >
        <Input
          ref={input}
          type="search"
          aria-label="Find a partner"
          placeholder="Find a partner"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="mt-3 grid">
          {matches.map((partner) => (
            <button
              key={partner.id}
              type="button"
              aria-pressed={partner.id === selected?.id}
              className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-[var(--canvas)] aria-pressed:bg-[var(--brand-soft)]"
              onClick={() => {
                onSelect(partner.id);
                setOpen(false);
                setSearch("");
              }}
            >
              <PartnerLabel partner={partner} />
            </button>
          ))}
          {!matches.length && (
            <p role="status" className="py-3 text-sm text-[var(--muted)]">
              No partners found.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
