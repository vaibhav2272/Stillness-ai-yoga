import type { CoachFeatures } from "@/types/features";

export type Role =
  | "user"
  | "pending_coach"
  | "coach"
  | "rejected_coach"
  | "admin";

export type CoachApprovalStatus = "pending" | "approved" | "rejected";

/**
 * Mirrors the Firestore `users/{uid}` document schema.
 */
export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: Role;
  emailVerified: boolean;
  coachFeatures: CoachFeatures;
  /** ISO string after normalization on the client/server, or null while pending. */
  createdAt: string | null;
}

export interface Session {
  user: UserProfile;
}
