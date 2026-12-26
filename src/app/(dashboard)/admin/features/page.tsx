"use client";

import * as React from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { AlertCircle, Loader2, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { RoleBadge } from "@/components/layout/role-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { COACH_FEATURE_DEFINITIONS } from "@/config/features";
import { useAuth } from "@/context/auth-context";
import { getAuthErrorMessage } from "@/lib/auth-errors";
import { db } from "@/lib/firebase";
import { mapUserDoc, setCoachFeatureFlag } from "@/lib/firestore-users";
import type { UserProfile } from "@/types/auth";
import type { CoachFeatureKey } from "@/types/features";

export default function AdminFeaturesPage() {
  const { isFirebaseConfigured, profile } = useAuth();
  const [coaches, setCoaches] = React.useState<UserProfile[]>([]);
  const [loading, setLoading] = React.useState<boolean>(isFirebaseConfigured);
  const [savingKey, setSavingKey] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!isFirebaseConfigured || !db || profile?.role !== "admin") {
      setLoading(false);
      return;
    }

    const q = query(collection(db, "users"), where("role", "==", "coach"));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((docSnap) =>
          mapUserDoc(docSnap.id, docSnap.data() as Record<string, unknown>),
        );
        items.sort((a, b) => a.name.localeCompare(b.name));
        setCoaches(items);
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

  async function handleToggle(
    coach: UserProfile,
    feature: CoachFeatureKey,
    nextValue: boolean,
  ) {
    const lockKey = `${coach.uid}:${feature}`;
    setError(null);
    setSavingKey(lockKey);

    // Optimistically update local state; Firestore listener confirms or we roll back.
    setCoaches((prev) =>
      prev.map((item) =>
        item.uid === coach.uid
          ? {
              ...item,
              coachFeatures: { ...item.coachFeatures, [feature]: nextValue },
            }
          : item,
      ),
    );

    try {
      await setCoachFeatureFlag(coach.uid, feature, nextValue);
    } catch (err) {
      setCoaches((prev) =>
        prev.map((item) =>
          item.uid === coach.uid
            ? {
                ...item,
                coachFeatures: { ...item.coachFeatures, [feature]: !nextValue },
              }
            : item,
        ),
      );
      setError(getAuthErrorMessage(err));
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Feature Access"
        description="Toggle coach feature flags individually for each approved coach."
      />

      {!isFirebaseConfigured && (
        <div className="flex items-start gap-2.5 rounded-xl border border-status-pending-border bg-status-pending-bg px-4 py-3 text-sm text-status-pending-fg">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Firebase keys are not set yet. Add your keys in{" "}
            <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-xs">.env.local</code>{" "}
            to toggle live coach permissions in Firestore.
          </span>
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
          <CardTitle>Approved Coaches</CardTitle>
          <CardDescription>
            Changes take effect immediately in Firestore and gate coach navigation and pages.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading approved coaches…
            </div>
          ) : coaches.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="No approved coaches yet"
              description={
                isFirebaseConfigured
                  ? "Approve a pending coach on Admin → Approvals to configure their feature toggles here."
                  : "Approved coaches and their live feature switches will appear here once Firebase is connected."
              }
            />
          ) : (
            <div className="space-y-4">
              {coaches.map((coach) => (
                <div
                  key={coach.uid}
                  className="rounded-2xl border border-border-soft bg-canvas/70 p-4 sm:p-5"
                >
                  <div className="mb-4 flex flex-wrap items-center gap-3">
                    <Avatar name={coach.name} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-ink">
                          {coach.name}
                        </p>
                        <RoleBadge role={coach.role} />
                      </div>
                      <p className="truncate text-xs text-slate-muted">{coach.email}</p>
                    </div>
                  </div>

                  <div className="divide-y divide-border-soft rounded-xl border border-border-soft bg-surface px-4">
                    {COACH_FEATURE_DEFINITIONS.map((feature) => {
                      const enabled = Boolean(coach.coachFeatures[feature.key]);
                      const busy = savingKey === `${coach.uid}:${feature.key}`;
                      return (
                        <div
                          key={feature.key}
                          className="flex items-center justify-between gap-4 py-3.5"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-slate-ink">
                                {feature.label}
                              </span>
                              <code className="rounded bg-surface-muted px-1.5 py-0.5 text-[11px] text-slate-muted">
                                {feature.key}
                              </code>
                            </div>
                            <p className="text-xs leading-relaxed text-slate-muted">
                              {feature.description}
                            </p>
                          </div>
                          <Switch
                            checked={enabled}
                            disabled={busy}
                            label={`Toggle ${feature.label} for ${coach.name}`}
                            onCheckedChange={(checked) =>
                              handleToggle(coach, feature.key, checked)
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Feature Key Reference</CardTitle>
          <CardDescription>
            All flags default to <code className="rounded bg-surface-muted px-1 py-0.5 text-xs">false</code> until a coach is approved.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          {COACH_FEATURE_DEFINITIONS.map((feature) => (
            <div
              key={feature.key}
              className="rounded-xl border border-border-soft bg-canvas p-3.5"
            >
              <code className="text-xs font-medium text-sage-700">
                {feature.key}
              </code>
              <p className="mt-1 text-xs leading-relaxed text-slate-muted">
                {feature.description}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
