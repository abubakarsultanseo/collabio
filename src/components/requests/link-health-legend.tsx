const entries = [
  ["var(--green)", "Verified"],
  ["var(--red)", "Removed or warning"],
  ["var(--muted)", "No confirmed result. Open link health for details."],
];

export function LinkHealthLegend() {
  return (
    <details className="text-xs text-[var(--muted)]">
      <summary className="w-fit cursor-pointer py-2">
        Link health legend
      </summary>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 pb-2">
        {entries.map(([color, text]) => (
          <li key={text} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="size-2 rounded-full"
              style={{ backgroundColor: color }}
            />
            {text}
          </li>
        ))}
      </ul>
    </details>
  );
}
