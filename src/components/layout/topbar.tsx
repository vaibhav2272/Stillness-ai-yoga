"use client";

import { useRouter } from "next/navigation";
import { LogOut, Menu } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { RoleBadge } from "@/components/layout/role-badge";
import { RolePreviewSwitcher } from "@/components/layout/role-preview-switcher";
import { InstallAppButton } from "@/components/InstallAppButton";
import type { UserProfile } from "@/types/auth";

export interface TopbarProps {
  user: UserProfile;
  onOpenMobileMenu: () => void;
  showRolePreview?: boolean;
  onLogout?: () => Promise<void>;
}

export function Topbar({
  user,
  onOpenMobileMenu,
  showRolePreview = false,
  onLogout,
}: TopbarProps) {
  const router = useRouter();

  async function handleLogout() {
    if (!onLogout) return;
    await onLogout();
    router.push("/login");
  }

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-border-soft bg-canvas/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <div className="flex items-center gap-2.5 lg:hidden">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-slate-body transition-colors hover:bg-surface-muted hover:text-slate-ink"
        >
          <Menu className="h-5 w-5" />
        </button>
        <Logo href="/" />
      </div>

      <div className="hidden lg:flex lg:items-center lg:gap-2.5">
        <RoleBadge role={user.role} />
        <span className="text-xs text-slate-muted">
          {showRolePreview
            ? "Preview mode (add Firebase keys in .env.local for live auth)"
            : user.email}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <InstallAppButton />
        {showRolePreview && <RolePreviewSwitcher currentRole={user.role} />}
        {onLogout && (
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-soft bg-surface px-3 text-xs font-medium text-slate-body transition-colors hover:bg-surface-muted hover:text-slate-ink"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        )}
      </div>
    </header>
  );
}
