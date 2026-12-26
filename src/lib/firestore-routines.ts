import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import type {
  BreathingConfig,
  PoseKeyframe,
  RepExerciseConfig,
  RoutineBenefit,
  RoutineDoc,
  RoutineType,
} from "@/types/routine";

export const LOCAL_ROUTINES_STORAGE_KEY = "stillness_ai_preview_routines_v1";

function normalizeTimestamp(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === "string") return value;
  return null;
}

export function mapRoutineDoc(
  id: string,
  data: Record<string, unknown>,
): RoutineDoc {
  const type = data.type;
  const safeType: RoutineType =
    type === "rep_exercise" || type === "breathing" ? type : "pose_hold";

  return {
    id,
    title: typeof data.title === "string" ? data.title : "Untitled Routine",
    description: typeof data.description === "string" ? data.description : "",
    type: safeType,
    coachId: typeof data.coachId === "string" ? data.coachId : "",
    coachName: typeof data.coachName === "string" ? data.coachName : "Coach",
    isPublished: Boolean(data.isPublished),
    poses: Array.isArray(data.poses) ? (data.poses as PoseKeyframe[]) : [],
    repConfig:
      data.repConfig && typeof data.repConfig === "object"
        ? (data.repConfig as RepExerciseConfig)
        : undefined,
    breathingConfig:
      data.breathingConfig && typeof data.breathingConfig === "object"
        ? (data.breathingConfig as BreathingConfig)
        : undefined,
    benefits: Array.isArray(data.benefits)
      ? (data.benefits as RoutineBenefit[])
      : undefined,
    createdAt: normalizeTimestamp(data.createdAt),
    updatedAt: normalizeTimestamp(data.updatedAt),
  };
}

export interface RoutineWriteInput {
  title: string;
  description: string;
  type: RoutineType;
  coachId: string;
  coachName: string;
  isPublished: boolean;
  poses: PoseKeyframe[];
  repConfig?: RepExerciseConfig;
  breathingConfig?: BreathingConfig;
  benefits?: RoutineBenefit[];
}

function cleanPayload(input: RoutineWriteInput) {
  const payload: Record<string, unknown> = {
    title: input.title.trim(),
    description: input.description.trim(),
    type: input.type,
    coachId: input.coachId,
    coachName: input.coachName,
    isPublished: input.isPublished,
    poses: input.poses,
  };

  if (input.type === "rep_exercise" && input.repConfig) {
    payload.repConfig = input.repConfig;
  }

  if (input.type === "breathing" && input.breathingConfig) {
    payload.breathingConfig = input.breathingConfig;
  }

  if (input.benefits && input.benefits.length > 0) {
    payload.benefits = input.benefits;
  }

  return payload;
}

export async function createRoutineDoc(input: RoutineWriteInput): Promise<string> {
  if (!db) throw new Error("Firebase is not configured.");
  const ref = await addDoc(collection(db, "routines"), {
    ...cleanPayload(input),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateRoutineDoc(
  id: string,
  input: RoutineWriteInput,
): Promise<void> {
  if (!db) throw new Error("Firebase is not configured.");
  await updateDoc(doc(db, "routines", id), {
    ...cleanPayload(input),
    updatedAt: serverTimestamp(),
  });
}

export async function setRoutinePublished(
  id: string,
  isPublished: boolean,
): Promise<void> {
  if (!db) throw new Error("Firebase is not configured.");
  await updateDoc(doc(db, "routines", id), {
    isPublished,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteRoutineDoc(id: string): Promise<void> {
  if (!db) throw new Error("Firebase is not configured.");
  await deleteDoc(doc(db, "routines", id));
}

export function loadLocalRoutines(): RoutineDoc[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_ROUTINES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RoutineDoc[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalRoutines(routines: RoutineDoc[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      LOCAL_ROUTINES_STORAGE_KEY,
      JSON.stringify(routines),
    );
  } catch {
    // Ignore storage quota errors in local preview mode.
  }
}
