"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { MobileNav } from "@/components/layout/mobile-nav";
import { RoleGuard } from "@/components/layout/role-guard";
import { Sidebar, SidebarContent } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { Sheet } from "@/components/ui/sheet";
import { getNavForRole } from "@/config/navigation";
import { useAuth } from "@/context/auth-context";
import type { Role, UserProfile } from "@/types/auth";

export interface AppShellProps {
  /** Fallback preview profile when Firebase env vars are not set yet. */
  user: UserProfile;
  showRolePreview?: boolean;
  children: React.ReactNode;
}

/**
 * Shared responsive shell for user, coach, and admin workspaces.
 * Uses the live Firebase Auth profile when configured, otherwise falls back
 * to the dev-only preview profile and role switcher.
 */
export function AppShell({
  user: previewUser,
  showRolePreview = false,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const pathname = usePathname();
  const { profile, isFirebaseConfigured, logout } = useAuth();

  const activeUser = isFirebaseConfigured && profile ? profile : previewUser;
  const displayRolePreview = showRolePreview && !isFirebaseConfigured;
  const logoutHandler = isFirebaseConfigured ? logout : undefined;

  const sectionRole: Role = pathname.startsWith("/admin")
    ? "admin"
    : pathname.startsWith("/coach")
      ? "coach"
      : pathname.startsWith("/user")
        ? "user"
        : activeUser.role;

  const navItems = getNavForRole(sectionRole);

  return (
    <div className="min-h-dvh overflow-x-clip bg-canvas">
      <Sidebar user={activeUser} items={navItems} onLogout={logoutHandler} />

      <Sheet
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title="Navigation"
      >
        <SidebarContent
          user={activeUser}
          items={navItems}
          showBrand={false}
          onNavigate={() => setMobileMenuOpen(false)}
          onLogout={logoutHandler}
        />
      </Sheet>

      <div className="flex min-h-dvh flex-col lg:pl-64">
        <Topbar
          user={activeUser}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          showRolePreview={displayRolePreview}
          onLogout={logoutHandler}
        />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-28 sm:px-6 sm:pt-8 lg:px-8 lg:pb-12">
          <RoleGuard>{children}</RoleGuard>
        </main>
      </div>

      <MobileNav items={navItems} />
    </div>
  );
}
