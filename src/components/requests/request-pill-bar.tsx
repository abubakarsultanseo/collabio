import { cn } from "@/lib/utils";

export const requestPillBar =
  "grid w-full gap-1 rounded-full bg-[#a3a3a3] p-1.5";

export function requestPill(active: boolean) {
  return cn(
    "flex min-h-10 min-w-0 items-center justify-center gap-1 rounded-full px-1.5 py-2 text-center text-xs font-semibold leading-tight text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] motion-reduce:transition-none sm:min-h-12 sm:px-4 sm:text-sm",
    active ? "bg-black" : "bg-[#6b6b6b] hover:bg-[#535353]",
  );
}
