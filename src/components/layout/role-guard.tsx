"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { useAuth } from "@/context/auth-context";
import {
  canAccessRoute,
  getHomeRouteForRole,
  isPendingOrRejectedCoach,
} from "@/lib/permissions";

/**
 * Client-side RBAC guard for dashboard routes.
 * - When Firebase is NOT configured, stays transparent so the dev role switcher works.
 * - When Firebase IS configured:
 *   1. Unauthenticated -> /login
 *   2. Unverified email (non-admin) -> /verify-email
 *   3. pending_coach / rejected_coach -> /pending-approval
 *   4. Wrong role for current route -> role's home route
 */
export function RoleGuard({ children }: { children: React.ReactNode }) {
  const { user, profile, loading, isFirebaseConfigured } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const redirectTarget = React.useMemo(() => {
    if (!isFirebaseConfigured || loading) return null;
    if (!user) return "/login";
    if (!profile) return null;

    if (!user.emailVerified && profile.role !== "admin") {
      return "/verify-email";
    }

    if (isPendingOrRejectedCoach(profile.role)) {
      return "/pending-approval";
    }

    if (!canAccessRoute(profile.role, pathname)) {
      return getHomeRouteForRole(profile.role);
    }

    return null;
  }, [isFirebaseConfigured, loading, user, profile, pathname]);

  React.useEffect(() => {
    if (redirectTarget) {
      router.replace(redirectTarget);
    }
  }, [redirectTarget, router]);

  if (!isFirebaseConfigured) {
    return <>{children}</>;
  }

  if (loading || redirectTarget) {
    return (
      <div className="space-y-4">
        <LoadingSkeleton className="h-9 w-56" />
        <LoadingSkeleton className="h-4 w-96 max-w-full" />
        <div className="grid gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-3">
          <LoadingSkeleton className="h-28 w-full" />
          <LoadingSkeleton className="h-28 w-full" />
          <LoadingSkeleton className="h-28 w-full" />
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="rounded-2xl border border-status-pending-border bg-status-pending-bg p-6 text-sm text-status-pending-fg">
        We could not load your user profile from Firestore yet. Confirm that your{" "}
        <code className="font-mono text-xs">users/{"{uid}"}</code> document exists
        and your Firestore Security Rules are published.
      </div>
    );
  }

  return <>{children}</>;
}
