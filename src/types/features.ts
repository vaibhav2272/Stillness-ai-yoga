export type CoachFeatureKey =
  | "canCreateRoutines"
  | "canUploadVideos"
  | "canViewClients";

export interface CoachFeatures {
  canCreateRoutines: boolean;
  canUploadVideos: boolean;
  canViewClients: boolean;
}

export interface CoachFeatureDefinition {
  key: CoachFeatureKey;
  label: string;
  description: string;
  defaultEnabled: boolean;
}
