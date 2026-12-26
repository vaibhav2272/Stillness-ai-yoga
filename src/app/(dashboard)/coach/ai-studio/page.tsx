"use client";

import { CoachStudio } from "@/components/coach/coach-studio";
import { FeatureGate } from "@/components/layout/feature-gate";
import { PageHeader } from "@/components/layout/page-header";
import { APPROVED_COACH_FEATURES } from "@/config/features";
import { useAuth } from "@/context/auth-context";
import type { UserProfile } from "@/types/auth";

export default function CoachAiStudioPage() {
  const { profile, isFirebaseConfigured } = useAuth();
  const effectiveUser: Pick<UserProfile, "role" | "coachFeatures"> =
    isFirebaseConfigured && profile
      ? profile
      : { role: "coach", coachFeatures: APPROVED_COACH_FEATURES };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI & Video Studio"
        description="Upload practice videos to extract pose keyframes frame-by-frame or switch to live camera and breathing builders."
      />
      <FeatureGate
        user={effectiveUser}
        feature="canUploadVideos"
        featureLabel="Upload Videos"
      >
        <CoachStudio defaultTab="video" />
      </FeatureGate>
    </div>
  );
}
