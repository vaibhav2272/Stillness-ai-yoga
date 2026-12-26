import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from "firebase/firestore";
import {
  APPROVED_COACH_FEATURES,
  LOCKED_COACH_FEATURES,
} from "@/config/features";
import { db } from "@/lib/firebase";
import type { Role, UserProfile } from "@/types/auth";
import type { CoachFeatureKey, CoachFeatures } from "@/types/features";

function normalizeTimestamp(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === "string") return value;
  return null;
}

function normalizeCoachFeatures(raw: unknown): CoachFeatures {
  if (!raw || typeof raw !== "object") {
    return { ...LOCKED_COACH_FEATURES };
  }
  const obj = raw as Partial<Record<CoachFeatureKey, unknown>>;
  return {
    canCreateRoutines: Boolean(obj.canCreateRoutines),
    canUploadVideos: Boolean(obj.canUploadVideos),
    canViewClients: Boolean(obj.canViewClients),
  };
}

export function mapUserDoc(uid: string, data: Record<string, unknown>): UserProfile {
  return {
    uid: typeof data.uid === "string" ? data.uid : uid,
    name: typeof data.name === "string" ? data.name : "Member",
    email: typeof data.email === "string" ? data.email : "",
    role: (data.role as Role) ?? "user",
    emailVerified: Boolean(data.emailVerified),
    coachFeatures: normalizeCoachFeatures(data.coachFeatures),
    createdAt: normalizeTimestamp(data.createdAt),
  };
}

export async function createUserProfile(input: {
  uid: string;
  name: string;
  email: string;
  role: "user" | "pending_coach";
}): Promise<void> {
  if (!db) throw new Error("Firebase is not configured.");

  await setDoc(doc(db, "users", input.uid), {
    uid: input.uid,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    role: input.role,
    emailVerified: false,
    coachFeatures: { ...LOCKED_COACH_FEATURES },
    createdAt: serverTimestamp(),
  });
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  if (!db) return null;
  const snapshot = await getDoc(doc(db, "users", uid));
  if (!snapshot.exists()) return null;
  return mapUserDoc(snapshot.id, snapshot.data() as Record<string, unknown>);
}

export async function syncEmailVerifiedStatus(uid: string, verified: boolean): Promise<void> {
  if (!db) return;
  await updateDoc(doc(db, "users", uid), {
    emailVerified: verified,
  });
}

export async function approveCoachAccount(uid: string): Promise<void> {
  if (!db) throw new Error("Firebase is not configured.");
  await updateDoc(doc(db, "users", uid), {
    role: "coach",
    coachFeatures: { ...APPROVED_COACH_FEATURES },
  });
}

export async function rejectCoachAccount(uid: string): Promise<void> {
  if (!db) throw new Error("Firebase is not configured.");
  await updateDoc(doc(db, "users", uid), {
    role: "rejected_coach",
    coachFeatures: { ...LOCKED_COACH_FEATURES },
  });
}

export async function setCoachFeatureFlag(
  uid: string,
  feature: CoachFeatureKey,
  enabled: boolean,
): Promise<void> {
  if (!db) throw new Error("Firebase is not configured.");
  await updateDoc(doc(db, "users", uid), {
    [`coachFeatures.${feature}`]: enabled,
  });
}
