"use client";

import * as React from "react";
import Link from "next/link";
import { collection, onSnapshot } from "firebase/firestore";
import { ArrowRight, SlidersHorizontal, UserCheck } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { RoleBadge } from "@/components/layout/role-badge";
import { StatCard } from "@/components/shared/stat-card";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { COACH_FEATURE_DEFINITIONS } from "@/config/features";
import { useAuth } from "@/context/auth-context";
import { db } from "@/lib/firebase";

export default function AdminDashboardPage() {
  const { isFirebaseConfigured, profile } = useAuth();
  const [counts, setCounts] = React.useState<{
    pending: number;
    coaches: number;
    users: number;
  } | null>(null);

  React.useEffect(() => {
    if (!isFirebaseConfigured || !db || profile?.role !== "admin") {
      return;
    }

    const unsubscribe = onSnapshot(collection(db, "users"), (snapshot) => {
      let pending = 0;
      let coaches = 0;
      let users = 0;
      for (const docSnap of snapshot.docs) {
        const role = docSnap.data().role;
        if (role === "pending_coach") pending += 1;
        else if (role === "coach") coaches += 1;
        else if (role === "user") users += 1;
      }
      setCounts({ pending, coaches, users });
    });

    return () => unsubscribe();
  }, [isFirebaseConfigured, profile?.role]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Overview"
        description="Manage coach applications, approve or reject pending_coach accounts, and control per-coach feature access."
        badge={<RoleBadge role="admin" />}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Pending coaches"
          value={counts ? counts.pending : "—"}
          hint="Awaiting review"
        />
        <StatCard
          label="Approved coaches"
          value={counts ? counts.coaches : "—"}
          hint="Active instructors"
        />
        <StatCard
          label="Clients"
          value={counts ? counts.users : "—"}
          hint="Registered user accounts"
        />
        <StatCard
          label="Feature flags"
          value={COACH_FEATURE_DEFINITIONS.length}
          hint="Configurable per coach"
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="transition-shadow hover:shadow-[var(--shadow-soft)]">
          <CardHeader>
            <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-status-pending-bg text-status-pending-fg">
              <UserCheck className="h-5 w-5" />
            </div>
            <CardTitle>Coach Approvals Queue</CardTitle>
            <CardDescription>
              Review incoming <code className="rounded bg-surface-muted px-1.5 py-0.5 text-xs">pending_coach</code> accounts and approve or reject access.
            </CardDescription>
          </CardHeader>
          <div className="px-5 pb-5 sm:px-6 sm:pb-6">
            <Link
              href="/admin/coaches"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-sage-700 hover:text-sage-800"
            >
              Open approvals
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </Card>

        <Card className="transition-shadow hover:shadow-[var(--shadow-soft)]">
          <CardHeader>
            <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sage-50 text-sage-600">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <CardTitle>Coach Feature Access</CardTitle>
            <CardDescription>
              Toggle <code className="rounded bg-surface-muted px-1 py-0.5 text-xs">canCreateRoutines</code>,{" "}
              <code className="rounded bg-surface-muted px-1 py-0.5 text-xs">canUploadVideos</code>, and{" "}
              <code className="rounded bg-surface-muted px-1 py-0.5 text-xs">canViewClients</code> per coach.
            </CardDescription>
          </CardHeader>
          <div className="px-5 pb-5 sm:px-6 sm:pb-6">
            <Link
              href="/admin/features"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-sage-700 hover:text-sage-800"
            >
              Manage features
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
