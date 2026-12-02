const markMask = 'url("/collabio-mark.png") center / contain no-repeat';

export function Brand() {
  return (
    <span className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--brand-soft)]"
      >
        <span
          className="size-7 bg-[#c4623f] dark:bg-[#e08a66]"
          style={{ mask: markMask, WebkitMask: markMask }}
        />
      </span>
      <span>
        <span className="block text-sm font-bold">Collabio</span>
        <span className="block text-xs text-[var(--muted)]">
          Partner outreach workspace
        </span>
      </span>
    </span>
  );
}
