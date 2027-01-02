"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  CalendarClock,
  Compass,
  Home,
  Layers,
  Lock,
  LogOut,
  Settings,
  Shield,
  SlidersHorizontal,
  Sparkles,
  User,
  UserCheck,
  Users,
} from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { Avatar } from "@/components/ui/avatar";
import { RoleBadge } from "@/components/layout/role-badge";
import type { NavIconName, NavItem } from "@/config/navigation";
import { cn } from "@/lib/utils";
import type { UserProfile } from "@/types/auth";

export const NAV_ICONS: Record<NavIconName, React.ComponentType<{ className?: string }>> = {
  home: Home,
  sparkles: Sparkles,
  compass: Compass,
  calendarClock: CalendarClock,
  activity: Activity,
  user: User,
  users: Users,
  layers: Layers,
  settings: Settings,
  shield: Shield,
  userCheck: UserCheck,
  sliders: SlidersHorizontal,
};

export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/user" || href === "/coach" || href === "/admin") {
    return pathname === href;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export interface SidebarContentProps {
  user: UserProfile;
  items: NavItem[];
  onNavigate?: () => void;
  showBrand?: boolean;
  onLogout?: () => Promise<void>;
}

export function SidebarContent({
  user,
  items,
  onNavigate,
  showBrand = true,
  onLogout,
}: SidebarContentProps) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    if (!onLogout) return;
    await onLogout();
    onNavigate?.();
    router.push("/login");
  }

  return (
    <div className="flex h-full flex-col">
      {showBrand && (
        <div className="flex h-16 items-center border-b border-border-soft px-5">
          <Logo href="/" />
        </div>
      )}

      <nav aria-label="Primary navigation" className="flex-1 space-y-1 p-3">
        {items.map((item) => {
          const Icon = NAV_ICONS[item.icon];
          const active = isNavItemActive(pathname, item.href);
          const featureLocked =
            user.role === "coach" &&
            item.requiredFeature !== undefined &&
            !user.coachFeatures[item.requiredFeature];

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "bg-sage-100 text-sage-800"
                  : "text-slate-body hover:bg-surface-muted hover:text-slate-ink",
              )}
            >
              <Icon
                className={cn(
                  "h-4.5 w-4.5 shrink-0",
                  active ? "text-sage-600" : "text-slate-muted",
                )}
              />
              <span className="flex-1 truncate">{item.label}</span>
              {featureLocked && (
                <Lock
                  aria-label="Disabled by admin"
                  className="h-3.5 w-3.5 shrink-0 text-slate-muted/70"
                />
              )}
            </Link>
          );
        })}
      </nav>

      <div className="space-y-2 border-t border-border-soft p-4">
        <div className="flex items-center gap-3 rounded-xl bg-canvas p-2.5">
          <Avatar name={user.name} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-ink">
              {user.name}
            </p>
            <div className="mt-0.5">
              <RoleBadge role={user.role} />
            </div>
          </div>
        </div>
        {onLogout && (
          <button
            type="button"
            onClick={handleLogout}
            className="flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border-soft bg-surface px-3 text-xs font-medium text-slate-body transition-colors hover:bg-surface-muted hover:text-slate-ink"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        )}
      </div>
    </div>
  );
}

export interface SidebarProps {
  user: UserProfile;
  items: NavItem[];
  onLogout?: () => Promise<void>;
}

export function Sidebar({ user, items, onLogout }: SidebarProps) {
  return (
    <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-border-soft lg:bg-surface">
      <SidebarContent user={user} items={items} onLogout={onLogout} />
    </aside>
  );
}
