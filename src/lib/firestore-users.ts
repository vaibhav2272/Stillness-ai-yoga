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

/** Deduplicates concurrent auto-profile checks between login() and onAuthStateChanged. */
const inFlightEnsure = new Map<string, Promise<UserProfile>>();

/** Prevents onAuthStateChanged from auto-creating a "user" doc mid-registration. */
let registrationInProgress = false;

export function setRegistrationInProgress(active: boolean): void {
  registrationInProgress = active;
}

export function isRegistrationInProgress(): boolean {
  return registrationInProgress;
}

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
    name: typeof data.name === "string" ? data.name : "User",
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
  emailVerified?: boolean;
}): Promise<UserProfile> {
  if (!db) throw new Error("Firebase is not configured.");

  const safeName =
    input.name.trim() || input.email.split("@")[0]?.trim() || "User";
  const safeEmail = input.email.trim().toLowerCase();
  const safeVerified = Boolean(input.emailVerified);

  await setDoc(doc(db, "users", input.uid), {
    uid: input.uid,
    name: safeName,
    email: safeEmail,
    role: input.role,
    emailVerified: safeVerified,
    coachFeatures: { ...LOCKED_COACH_FEATURES },
    createdAt: serverTimestamp(),
  });

  return {
    uid: input.uid,
    name: safeName,
    email: safeEmail,
    role: input.role,
    emailVerified: safeVerified,
    coachFeatures: { ...LOCKED_COACH_FEATURES },
    createdAt: new Date().toISOString(),
  };
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  if (!db) return null;
  const snapshot = await getDoc(doc(db, "users", uid));
  if (!snapshot.exists()) return null;
  return mapUserDoc(snapshot.id, snapshot.data() as Record<string, unknown>);
}

export interface AuthUserLike {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
}

/**
 * Fetches `users/{uid}` from Firestore, and if missing, creates it automatically
 * with safe default fields (`role: "user"`) so valid Firebase Auth accounts never
 * get stuck on "Account profile not found".
 */
export async function ensureUserProfile(
  firebaseUser: AuthUserLike,
): Promise<UserProfile> {
  if (!db) throw new Error("Firebase is not configured.");

  const existingPromise = inFlightEnsure.get(firebaseUser.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const run = async (): Promise<UserProfile> => {
    const userRef = doc(db!, "users", firebaseUser.uid);
    const snapshot = await getDoc(userRef);

    if (snapshot.exists()) {
      const profile = mapUserDoc(
        snapshot.id,
        snapshot.data() as Record<string, unknown>,
      );

      // Keep Firestore emailVerified synced with Firebase Auth.
      if (firebaseUser.emailVerified && !profile.emailVerified) {
        try {
          await syncEmailVerifiedStatus(firebaseUser.uid, true);
          profile.emailVerified = true;
        } catch {
          // Non-fatal: Auth token remains source of truth until next refresh.
        }
      }

      return profile;
    }

    const fallbackName =
      firebaseUser.displayName?.trim() ||
      firebaseUser.email?.split("@")[0]?.trim() ||
      "User";
    const safeEmail = firebaseUser.email?.trim().toLowerCase() ?? "";

    await setDoc(userRef, {
      uid: firebaseUser.uid,
      email: safeEmail,
      name: fallbackName,
      role: "user",
      emailVerified: Boolean(firebaseUser.emailVerified),
      coachFeatures: { ...LOCKED_COACH_FEATURES },
      createdAt: serverTimestamp(),
    });

    return {
      uid: firebaseUser.uid,
      email: safeEmail,
      name: fallbackName,
      role: "user",
      emailVerified: Boolean(firebaseUser.emailVerified),
      coachFeatures: { ...LOCKED_COACH_FEATURES },
      createdAt: new Date().toISOString(),
    };
  };

  const promise = run().finally(() => {
    inFlightEnsure.delete(firebaseUser.uid);
  });

  inFlightEnsure.set(firebaseUser.uid, promise);
  return promise;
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
