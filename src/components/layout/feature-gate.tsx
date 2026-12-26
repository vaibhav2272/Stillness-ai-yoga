import * as React from "react";
import { Lock } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { hasCoachFeature } from "@/lib/permissions";
import type { UserProfile } from "@/types/auth";
import type { CoachFeatureKey } from "@/types/features";

export interface FeatureGateProps {
  user: Pick<UserProfile, "role" | "coachFeatures">;
  feature: CoachFeatureKey;
  featureLabel: string;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

/**
 * Guards coach UI sections behind admin-controlled feature toggles.
 */
export function FeatureGate({
  user,
  feature,
  featureLabel,
  children,
  fallback,
}: FeatureGateProps) {
  if (hasCoachFeature(user, feature)) {
    return <>{children}</>;
  }

  if (fallback) {
    return <>{fallback}</>;
  }

  return (
    <EmptyState
      icon={<Lock className="h-5 w-5" />}
      title={`${featureLabel} is disabled`}
      description="This tool is controlled by an administrator. Ask your admin to enable it for your coach account under Admin → Features."
    />
  );
}
