"use client";

import * as React from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import {
  AlertCircle,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Pencil,
  Trash2,
} from "lucide-react";
import {
  RoutineBuilder,
  type BuilderTab,
} from "@/components/coach/routine-builder";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { APPROVED_COACH_FEATURES } from "@/config/features";
import { useAuth } from "@/context/auth-context";
import { getAuthErrorMessage } from "@/lib/auth-errors";
import { db } from "@/lib/firebase";
import {
  createRoutineDoc,
  deleteRoutineDoc,
  loadLocalRoutines,
  mapRoutineDoc,
  saveLocalRoutines,
  setRoutinePublished,
  updateRoutineDoc,
  type RoutineWriteInput,
} from "@/lib/firestore-routines";
import { JOINT_LABELS } from "@/lib/pose-angles";
import type { UserProfile } from "@/types/auth";
import type { RoutineDoc, RoutineType } from "@/types/routine";

const TYPE_LABELS: Record<RoutineType, string> = {
  pose_hold: "Pose Hold",
  rep_exercise: "Rep Exercise",
  breathing: "Breathing",
};

function summarizeRoutine(routine: RoutineDoc): string {
  if (routine.type === "pose_hold") {
    return `${routine.poses.length} ${routine.poses.length === 1 ? "pose" : "poses"}`;
  }
  if (routine.type === "rep_exercise" && routine.repConfig) {
    return `${JOINT_LABELS[routine.repConfig.primaryJoint]} · ${routine.repConfig.startAngle}° → ${routine.repConfig.peakAngle}° · ${routine.repConfig.targetReps} reps`;
  }
  if (routine.type === "breathing" && routine.breathingConfig) {
    const b = routine.breathingConfig;
    return `${b.inhaleSec}-${b.holdInSec}-${b.exhaleSec}-${b.holdOutSec} · ${b.cycles} cycles${b.handToNoseCheck ? " · Hand-to-nose" : ""}`;
  }
  return "Custom routine";
}

export interface CoachStudioProps {
  defaultTab?: BuilderTab;
}

export function CoachStudio({ defaultTab = "camera" }: CoachStudioProps) {
  const { profile, isFirebaseConfigured } = useAuth();

  const coach: Pick<UserProfile, "uid" | "name" | "role" | "coachFeatures"> =
    isFirebaseConfigured && profile
      ? profile
      : {
          uid: "preview-coach",
          name: "Elena Brooks",
          role: "coach",
          coachFeatures: APPROVED_COACH_FEATURES,
        };

  const [routines, setRoutines] = React.useState<RoutineDoc[]>([]);
  const [loading, setLoading] = React.useState<boolean>(true);
  const [editingRoutine, setEditingRoutine] = React.useState<RoutineDoc | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  // Load routines from Firestore when configured, otherwise from localStorage.
  React.useEffect(() => {
    if (!isFirebaseConfigured || !db) {
      setRoutines(loadLocalRoutines());
      setLoading(false);
      return;
    }

    const q =
      coach.role === "admin"
        ? query(collection(db, "routines"))
        : query(collection(db, "routines"), where("coachId", "==", coach.uid));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((docSnap) =>
          mapRoutineDoc(docSnap.id, docSnap.data() as Record<string, unknown>),
        );
        items.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
        setRoutines(items);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(getAuthErrorMessage(err));
        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, [isFirebaseConfigured, coach.uid, coach.role]);

  async function handleSaveRoutine(input: RoutineWriteInput, existingId?: string) {
    setError(null);

    if (isFirebaseConfigured && db) {
      if (existingId) {
        await updateRoutineDoc(existingId, input);
      } else {
        await createRoutineDoc(input);
      }
      return;
    }

    // Local preview persistence when Firebase keys are not filled in yet.
    const now = new Date().toISOString();
    setRoutines((prev) => {
      const next = existingId
        ? prev.map((item) =>
            item.id === existingId
              ? { ...item, ...input, id: existingId, updatedAt: now }
              : item,
          )
        : [
            {
              ...input,
              id: `local-${Date.now()}`,
              createdAt: now,
              updatedAt: now,
            },
            ...prev,
          ];
      saveLocalRoutines(next);
      return next;
    });
  }

  async function handleTogglePublish(routine: RoutineDoc) {
    setError(null);
    setBusyId(routine.id);
    const nextPublished = !routine.isPublished;

    try {
      if (isFirebaseConfigured && db) {
        await setRoutinePublished(routine.id, nextPublished);
      } else {
        setRoutines((prev) => {
          const next = prev.map((item) =>
            item.id === routine.id ? { ...item, isPublished: nextPublished } : item,
          );
          saveLocalRoutines(next);
          return next;
        });
      }
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(routine: RoutineDoc) {
    setError(null);
    setBusyId(routine.id);

    try {
      if (isFirebaseConfigured && db) {
        await deleteRoutineDoc(routine.id);
      } else {
        setRoutines((prev) => {
          const next = prev.filter((item) => item.id !== routine.id);
          saveLocalRoutines(next);
          return next;
        });
      }
      if (editingRoutine?.id === routine.id) {
        setEditingRoutine(null);
      }
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {!isFirebaseConfigured && (
        <div className="flex items-start gap-2.5 rounded-xl border border-status-pending-border bg-status-pending-bg px-4 py-3 text-sm text-status-pending-fg">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Running in local preview mode — routines are saved in your browser so you can test the builder immediately. Add Firebase keys to{" "}
            <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-xs">.env.local</code>{" "}
            to sync to Cloud Firestore.
          </span>
        </div>
      )}

      <RoutineBuilder
        coach={coach}
        defaultTab={defaultTab}
        editingRoutine={editingRoutine}
        onCancelEdit={() => setEditingRoutine(null)}
        onSaveRoutine={handleSaveRoutine}
      />

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-status-rejected-border bg-status-rejected-bg px-4 py-3 text-sm text-status-rejected-fg"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Saved Routines ({routines.length})</CardTitle>
          <CardDescription>
            Publish routines to make them available to clients, edit configurations, or remove drafts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading saved routines…
            </div>
          ) : routines.length === 0 ? (
            <EmptyState
              icon={<Layers className="h-5 w-5" />}
              title="No routines yet"
              description="Capture poses or pick a breathing preset above and click Save as Draft or Publish Routine."
            />
          ) : (
            <div className="divide-y divide-border-soft">
              {routines.map((routine) => {
                const isBusy = busyId === routine.id;
                return (
                  <div
                    key={routine.id}
                    className="flex flex-col gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-ink">
                          {routine.title}
                        </p>
                        <Badge tone="slate">{TYPE_LABELS[routine.type]}</Badge>
                        <Badge tone={routine.isPublished ? "sage" : "pending"}>
                          {routine.isPublished ? "Published" : "Draft"}
                        </Badge>
                      </div>
                      {routine.description && (
                        <p className="text-xs text-slate-body">
                          {routine.description}
                        </p>
                      )}
                      <p className="text-xs text-slate-muted">
                        {summarizeRoutine(routine)}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => {
                          setEditingRoutine(routine);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>

                      <Button
                        type="button"
                        variant={routine.isPublished ? "outline" : "secondary"}
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleTogglePublish(routine)}
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : routine.isPublished ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                        {routine.isPublished ? "Unpublish" : "Publish"}
                      </Button>

                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={isBusy}
                        aria-label={`Delete ${routine.title}`}
                        onClick={() => handleDelete(routine)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
