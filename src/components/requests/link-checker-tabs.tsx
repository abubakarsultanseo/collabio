"use client";

import { useOptimistic, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RequestPillBar, requestPill } from "./request-pill-bar";

export function LinkCheckerTabs({
  tabs,
  selectedIndex,
}: {
  tabs: { label: string; href: string }[];
  selectedIndex: number;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [activeIndex, setActiveIndex] = useOptimistic(selectedIndex);

  return (
    <RequestPillBar
      as="nav"
      label="Live link views"
      count={tabs.length}
      selectedIndex={activeIndex}
    >
      {tabs.map(({ label, href }, index) => (
        <Link
          key={label}
          href={href}
          scroll={false}
          aria-current={selectedIndex === index ? "page" : undefined}
          className={requestPill(activeIndex === index)}
          onNavigate={(event) => {
            event.preventDefault();
            startTransition(() => {
              setActiveIndex(index);
              router.push(href, { scroll: false });
            });
          }}
        >
          {label}
        </Link>
      ))}
    </RequestPillBar>
  );
}
