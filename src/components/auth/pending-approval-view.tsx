"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { doc, onSnapshot } from "firebase/firestore";
import { CheckCircle2, Clock, Loader2, LogOut, XCircle } from "lucide-react";
import { RoleBadge } from "@/components/layout/role-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/context/auth-context";
import { db } from "@/lib/firebase";
import { mapUserDoc } from "@/lib/firestore-users";
import type { Role, UserProfile } from "@/types/auth";

export interface PendingApprovalViewProps {
  previewRole: Role;
}

export function PendingApprovalView({ previewRole }: PendingApprovalViewProps) {
  const router = useRouter();
  const { user, profile, loading, isFirebaseConfigured, logout } = useAuth();
  const [liveProfile, setLiveProfile] = React.useState<UserProfile | null>(null);

  // Subscribe to live status updates so approved/rejected coaches see changes immediately.
  React.useEffect(() => {
    if (!isFirebaseConfigured || !db || !user) {
      setLiveProfile(null);
      return;
    }

    const unsubscribe = onSnapshot(doc(db, "users", user.uid), (snapshot) => {
      if (snapshot.exists()) {
        setLiveProfile(mapUserDoc(snapshot.id, snapshot.data() as Record<string, unknown>));
      }
    });

    return () => unsubscribe();
  }, [isFirebaseConfigured, user]);

  const effectiveProfile = isFirebaseConfigured ? (liveProfile ?? profile) : null;
  const role: Role = effectiveProfile?.role ?? (previewRole === "rejected_coach" ? "rejected_coach" : "pending_coach");

  const isRejected = role === "rejected_coach";
  const isApproved = role === "coach" || role === "admin";

  if (isFirebaseConfigured && loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-slate-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Checking application status…
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="items-start">
        <div
          className={
            isApproved
              ? "mb-2 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-sage-100 text-sage-700"
              : isRejected
                ? "mb-2 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-status-rejected-bg text-status-rejected-fg"
                : "mb-2 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-status-pending-bg text-status-pending-fg"
          }
        >
          {isApproved ? (
            <CheckCircle2 className="h-5 w-5" />
          ) : isRejected ? (
            <XCircle className="h-5 w-5" />
          ) : (
            <Clock className="h-5 w-5" />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>
            {isApproved
              ? "Your coach account is approved"
              : isRejected
                ? "Coach application declined"
                : "Awaiting admin approval"}
          </CardTitle>
          <RoleBadge role={role} />
        </div>
        <CardDescription>
          {isApproved
            ? "An administrator has approved your application. You can now open the coach workspace."
            : isRejected
              ? "Your coach application was not approved at this time. Please reach out to the platform administrator if you think this was a mistake."
              : "Thanks for applying to coach on Stillness AI. This page updates automatically the moment an administrator reviews your account."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {effectiveProfile && (
          <div className="rounded-xl border border-border-soft bg-canvas px-4 py-3 text-xs text-slate-muted">
            <p className="font-medium text-slate-ink">{effectiveProfile.name}</p>
            <p className="mt-0.5">{effectiveProfile.email}</p>
            <p className="mt-1">
              Email status:{" "}
              <span className={effectiveProfile.emailVerified || user?.emailVerified ? "text-sage-700 font-medium" : "text-status-pending-fg font-medium"}>
                {effectiveProfile.emailVerified || user?.emailVerified ? "Verified" : "Unverified"}
              </span>
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          {isApproved ? (
            <Link
              href={role === "admin" ? "/admin" : "/coach"}
              className="inline-flex h-10 items-center rounded-xl bg-sage-500 px-4 text-sm font-medium text-white transition-colors hover:bg-sage-600"
            >
              Open workspace
            </Link>
          ) : !isFirebaseConfigured ? (
            <Link
              href="/user"
              className="inline-flex h-10 items-center rounded-xl bg-sage-500 px-4 text-sm font-medium text-white transition-colors hover:bg-sage-600"
            >
              Preview user layout
            </Link>
          ) : null}

          <Link
            href="/"
            className="inline-flex h-10 items-center rounded-xl border border-border-soft bg-surface px-4 text-sm font-medium text-slate-ink transition-colors hover:bg-surface-muted"
          >
            Back home
          </Link>

          {isFirebaseConfigured && user && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={async () => {
                await logout();
                router.push("/login");
              }}
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
