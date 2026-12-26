"use client";

import * as React from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { AlertCircle, Check, Loader2, UserCheck, X } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { RoleBadge } from "@/components/layout/role-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/context/auth-context";
import { getAuthErrorMessage } from "@/lib/auth-errors";
import { db } from "@/lib/firebase";
import {
  approveCoachAccount,
  mapUserDoc,
  rejectCoachAccount,
} from "@/lib/firestore-users";
import type { UserProfile } from "@/types/auth";

export default function AdminCoachesPage() {
  const { isFirebaseConfigured, profile } = useAuth();
  const [applicants, setApplicants] = React.useState<UserProfile[]>([]);
  const [loading, setLoading] = React.useState<boolean>(isFirebaseConfigured);
  const [busyUid, setBusyUid] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!isFirebaseConfigured || !db || profile?.role !== "admin") {
      setLoading(false);
      return;
    }

    const q = query(collection(db, "users"), where("role", "==", "pending_coach"));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((docSnap) =>
          mapUserDoc(docSnap.id, docSnap.data() as Record<string, unknown>),
        );
        items.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
        setApplicants(items);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(getAuthErrorMessage(err));
        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, [isFirebaseConfigured, profile?.role]);

  async function handleApprove(applicant: UserProfile) {
    setError(null);
    setFeedback(null);
    setBusyUid(applicant.uid);
    try {
      await approveCoachAccount(applicant.uid);
      setFeedback(`Approved ${applicant.name} as a coach and enabled default coach features.`);
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setBusyUid(null);
    }
  }

  async function handleReject(applicant: UserProfile) {
    setError(null);
    setFeedback(null);
    setBusyUid(applicant.uid);
    try {
      await rejectCoachAccount(applicant.uid);
      setFeedback(`Rejected coach application for ${applicant.name}.`);
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setBusyUid(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Coach Approvals"
        description="Review incoming pending_coach applications. Approve to grant coach access and features, or reject to decline."
        badge={<RoleBadge role="pending_coach" />}
      />

      {!isFirebaseConfigured && (
        <div className="flex items-start gap-2.5 rounded-xl border border-status-pending-border bg-status-pending-bg px-4 py-3 text-sm text-status-pending-fg">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Firebase keys are not set yet. Copy{" "}
            <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-xs">
              .env.local.example
            </code>{" "}
            to <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-xs">.env.local</code>{" "}
            to manage real <code className="font-mono text-xs">pending_coach</code> requests from Firestore.
          </span>
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-sage-200 bg-sage-50 px-4 py-3 text-sm text-sage-800">
          {feedback}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-status-rejected-border bg-status-rejected-bg px-4 py-3 text-sm text-status-rejected-fg"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Pending Coach Queue</CardTitle>
          <CardDescription>
            {isFirebaseConfigured
              ? `${applicants.length} ${applicants.length === 1 ? "applicant" : "applicants"} waiting for review.`
              : "Preview shell for approving and rejecting coach applicants."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading pending coach applications…
            </div>
          ) : applicants.length === 0 ? (
            <EmptyState
              icon={<UserCheck className="h-5 w-5" />}
              title="No pending coach requests"
              description={
                isFirebaseConfigured
                  ? "New coach applications submitted on /register will appear here automatically in real time."
                  : "Once Firebase is connected, applicants registering as a coach will appear here with Approve and Reject actions."
              }
            />
          ) : (
            <div className="divide-y divide-border-soft">
              {applicants.map((applicant) => {
                const isBusy = busyUid === applicant.uid;
                return (
                  <div
                    key={applicant.uid}
                    className="flex flex-col gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3">
                      <Avatar name={applicant.name} size="md" />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-slate-ink">
                            {applicant.name}
                          </p>
                          <Badge tone={applicant.emailVerified ? "sage" : "pending"}>
                            {applicant.emailVerified ? "Email verified" : "Email unverified"}
                          </Badge>
                        </div>
                        <p className="truncate text-xs text-slate-muted">
                          {applicant.email}
                        </p>
                        {applicant.createdAt && (
                          <p className="text-[11px] text-slate-muted">
                            Applied {new Date(applicant.createdAt).toLocaleDateString()}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleReject(applicant)}
                      >
                        {isBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <X className="h-4 w-4" />
                        )}
                        Reject
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleApprove(applicant)}
                      >
                        {isBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Check className="h-4 w-4" />
                        )}
                        Approve
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
