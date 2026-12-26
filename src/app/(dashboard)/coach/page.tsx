"use client";

import { Layers, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { RoleBadge } from "@/components/layout/role-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { APPROVED_COACH_FEATURES, COACH_FEATURE_DEFINITIONS } from "@/config/features";
import { useAuth } from "@/context/auth-context";
import { hasCoachFeature } from "@/lib/permissions";
import type { UserProfile } from "@/types/auth";

export default function CoachDashboardPage() {
  const { profile, isFirebaseConfigured } = useAuth();

  const effectiveUser: Pick<UserProfile, "role" | "coachFeatures"> =
    isFirebaseConfigured && profile
      ? profile
      : { role: "coach", coachFeatures: APPROVED_COACH_FEATURES };

  const enabledCount = COACH_FEATURE_DEFINITIONS.filter((feature) =>
    hasCoachFeature(effectiveUser, feature.key),
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Coach Overview"
        description="Approved coach workspace. Feature availability is controlled individually by an admin."
        badge={<RoleBadge role={effectiveUser.role} />}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Assigned clients" value="—" hint="Active client roster" />
        <StatCard label="Published routines" value="—" hint="Flows available to clients" />
        <StatCard
          label="Enabled features"
          value={`${enabledCount}/${COACH_FEATURE_DEFINITIONS.length}`}
          hint="Managed in Admin → Features"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Feature Access Summary</CardTitle>
          <CardDescription>
            Reflects the live <code className="rounded bg-surface-muted px-1.5 py-0.5 text-xs text-slate-ink">coachFeatures</code> flags on your account.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2.5 sm:grid-cols-3">
          {COACH_FEATURE_DEFINITIONS.map((feature) => {
            const enabled = hasCoachFeature(effectiveUser, feature.key);
            return (
              <div
                key={feature.key}
                className="flex items-center justify-between gap-3 rounded-xl border border-border-soft bg-canvas px-4 py-3"
              >
                <span className="text-sm font-medium text-slate-ink">
                  {feature.label}
                </span>
                <Badge tone={enabled ? "sage" : "slate"}>
                  {enabled ? "Enabled" : "Off"}
                </Badge>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="Recent client check-ins"
          description="Client adherence summaries and notes will appear here."
        />
        <EmptyState
          icon={<Layers className="h-5 w-5" />}
          title="Routine drafts"
          description="Build and assign calming yoga and mobility sequences once implemented."
        />
      </div>
    </div>
  );
}
