"use client";

import { CoachStudio } from "@/components/coach/coach-studio";
import { FeatureGate } from "@/components/layout/feature-gate";
import { PageHeader } from "@/components/layout/page-header";
import { APPROVED_COACH_FEATURES } from "@/config/features";
import { useAuth } from "@/context/auth-context";
import type { UserProfile } from "@/types/auth";

export default function CoachRoutinesPage() {
  const { profile, isFirebaseConfigured } = useAuth();
  const effectiveUser: Pick<UserProfile, "role" | "coachFeatures"> =
    isFirebaseConfigured && profile
      ? profile
      : { role: "coach", coachFeatures: APPROVED_COACH_FEATURES };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Coach Studio — Routines"
        description="Build pose-hold yoga flows, rep-based exercises, and guided breathing routines using live camera, video upload, or presets."
      />
      <FeatureGate
        user={effectiveUser}
        feature="canCreateRoutines"
        featureLabel="Create Routines"
      >
        <CoachStudio defaultTab="camera" />
      </FeatureGate>
    </div>
  );
}
