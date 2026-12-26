"use client";

import { Users } from "lucide-react";
import { FeatureGate } from "@/components/layout/feature-gate";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { APPROVED_COACH_FEATURES } from "@/config/features";
import { useAuth } from "@/context/auth-context";
import type { UserProfile } from "@/types/auth";

export default function CoachClientsPage() {
  const { profile, isFirebaseConfigured } = useAuth();
  const effectiveUser: Pick<UserProfile, "role" | "coachFeatures"> =
    isFirebaseConfigured && profile
      ? profile
      : { role: "coach", coachFeatures: APPROVED_COACH_FEATURES };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clients"
        description="Manage assigned clients, gated by the canViewClients feature flag."
      />
      <FeatureGate
        user={effectiveUser}
        feature="canViewClients"
        featureLabel="View Clients"
      >
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="Client roster placeholder"
          description="Assigned client profiles and progress snapshots will live here."
        />
      </FeatureGate>
    </div>
  );
}
