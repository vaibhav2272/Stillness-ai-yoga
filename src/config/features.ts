import type { CoachFeatureDefinition, CoachFeatures } from "@/types/features";

export const COACH_FEATURE_DEFINITIONS: CoachFeatureDefinition[] = [
  {
    key: "canCreateRoutines",
    label: "Create Routines",
    description: "Build, sequence, and publish custom yoga and mobility routines for clients.",
    defaultEnabled: false,
  },
  {
    key: "canUploadVideos",
    label: "Upload Videos",
    description: "Upload guided practice videos and exercise demonstrations to the platform.",
    defaultEnabled: false,
  },
  {
    key: "canViewClients",
    label: "View Clients",
    description: "Access assigned client profiles, attendance history, and wellness notes.",
    defaultEnabled: false,
  },
];

/** All coach features start disabled until an administrator approves the coach. */
export const LOCKED_COACH_FEATURES: CoachFeatures = {
  canCreateRoutines: false,
  canUploadVideos: false,
  canViewClients: false,
};

/** Enabled by default when an administrator approves a pending coach. */
export const APPROVED_COACH_FEATURES: CoachFeatures = {
  canCreateRoutines: true,
  canUploadVideos: true,
  canViewClients: true,
};
