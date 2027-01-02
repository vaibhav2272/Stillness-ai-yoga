import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { STRICT_SLEEP_MINUTES } from "@/lib/unity/schedule";
import { validateAndNormalizeState } from "@/lib/unity/storage";
import type { StillnessState } from "@/types/unity";

/**
 * Strips `undefined` values recursively because Firestore rejects undefined fields.
 */
function stripUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function fetchUnityStateFromFirestore(
  uid: string,
): Promise<StillnessState | null> {
  if (!db) return null;
  const ref = doc(db, "users", uid, "unity", "state");
  const snapshot = await getDoc(ref);
  if (!snapshot.exists()) return null;
  return validateAndNormalizeState(snapshot.data());
}

export async function saveUnityStateToFirestore(
  uid: string,
  state: StillnessState,
): Promise<void> {
  if (!db) return;
  const ref = doc(db, "users", uid, "unity", "state");
  const safePayload = stripUndefined({
    ...state,
    settings: {
      ...state.settings,
      sleepDurationMinutes: STRICT_SLEEP_MINUTES,
    },
    lastUpdatedAt: state.lastUpdatedAt || new Date().toISOString(),
  });

  await setDoc(ref, {
    ...safePayload,
    syncedAt: serverTimestamp(),
  });
}
