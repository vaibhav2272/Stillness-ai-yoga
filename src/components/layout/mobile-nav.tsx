"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ICONS, isNavItemActive } from "@/components/layout/sidebar";
import type { NavItem } from "@/config/navigation";
import { cn } from "@/lib/utils";

export interface MobileNavProps {
  items: NavItem[];
}

/** Fixed bottom tab bar for mobile viewports (< lg) with comfortable tap targets. */
export function MobileNav({ items }: MobileNavProps) {
  const pathname = usePathname();
  const primaryItems = items.filter((item) => item.mobilePrimary).slice(0, 5);

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border-soft bg-surface/95 backdrop-blur-md lg:hidden pb-safe"
    >
      <ul
        className="grid h-16 items-center px-2"
        style={{
          gridTemplateColumns: `repeat(${primaryItems.length}, minmax(0, 1fr))`,
        }}
      >
        {primaryItems.map((item) => {
          const Icon = NAV_ICONS[item.icon];
          const active = isNavItemActive(pathname, item.href);

          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className={cn(
                  "flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-medium transition-colors",
                  active
                    ? "text-sage-700"
                    : "text-slate-muted hover:text-slate-ink",
                )}
              >
                <span
                  className={cn(
                    "inline-flex h-7 w-10 items-center justify-center rounded-full transition-colors",
                    active ? "bg-sage-100 text-sage-700" : "bg-transparent",
                  )}
                >
                  <Icon className="h-4.5 w-4.5" />
                </span>
                <span className="truncate">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
