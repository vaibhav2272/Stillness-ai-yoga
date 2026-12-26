"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { doc, getDoc } from "firebase/firestore";
import { ArrowLeft, Loader2, Volume2, VolumeX } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { BreathingPlayer } from "@/components/practice/breathing-player";
import { PoseHoldPlayer } from "@/components/practice/pose-hold-player";
import { RawPoseHarness } from "@/components/practice/raw-pose-harness";
import { RepExercisePlayer } from "@/components/practice/rep-exercise-player";
import { BenefitsAccordion } from "@/components/shared/benefits-accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/context/auth-context";
import { db } from "@/lib/firebase";
import { loadLocalRoutines, mapRoutineDoc } from "@/lib/firestore-routines";
import { findSampleRoutine } from "@/lib/sample-routines";
import { cancelSpeech } from "@/lib/speech";
import type { RoutineDoc, RoutineType } from "@/types/routine";

const TYPE_LABEL: Record<RoutineType, string> = {
  pose_hold: "Yoga Poses",
  rep_exercise: "Rep Exercise",
  breathing: "Breathing",
};

export function PracticeSession() {
  const searchParams = useSearchParams();
  const routineId = searchParams.get("routineId")?.trim() || null;
  const { isFirebaseConfigured } = useAuth();

  const [routine, setRoutine] = React.useState<RoutineDoc | null>(null);
  const [loading, setLoading] = React.useState<boolean>(Boolean(routineId));
  const [notFound, setNotFound] = React.useState<boolean>(false);
  const [muted, setMuted] = React.useState<boolean>(false);

  React.useEffect(() => {
    if (!routineId) {
      setRoutine(null);
      setLoading(false);
      setNotFound(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setNotFound(false);

    async function load() {
      const sample = findSampleRoutine(routineId!);
      if (sample) {
        if (!cancelled) {
          setRoutine(sample);
          setLoading(false);
        }
        return;
      }

      if (isFirebaseConfigured && db) {
        try {
          const snapshot = await getDoc(doc(db, "routines", routineId!));
          if (!cancelled) {
            if (snapshot.exists()) {
              setRoutine(
                mapRoutineDoc(
                  snapshot.id,
                  snapshot.data() as Record<string, unknown>,
                ),
              );
            } else {
              setNotFound(true);
            }
            setLoading(false);
          }
          return;
        } catch {
          if (!cancelled) {
            setNotFound(true);
            setLoading(false);
          }
          return;
        }
      }

      const localMatch = loadLocalRoutines().find((item) => item.id === routineId);
      if (!cancelled) {
        if (localMatch) {
          setRoutine(localMatch);
        } else {
          setNotFound(true);
        }
        setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [routineId, isFirebaseConfigured]);

  function toggleMute() {
    setMuted((prev) => {
      if (!prev) cancelSpeech();
      return !prev;
    });
  }

  if (!routineId) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="AI Practice"
          description="Pick a starter routine below or use the raw MediaPipe pose test view."
          action={
            <Link
              href="/user/routines"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-soft bg-surface px-3.5 text-sm font-medium text-slate-ink transition-colors hover:bg-surface-muted"
            >
              Browse Routines
            </Link>
          }
        />
        <RawPoseHarness />
      </div>
    );
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center gap-2 py-16 text-sm text-slate-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Preparing your practice session…
        </CardContent>
      </Card>
    );
  }

  if (notFound || !routine) {
    return (
      <Card>
        <CardContent className="space-y-4 py-12 text-center">
          <p className="text-base font-semibold text-slate-ink">
            Routine not found
          </p>
          <p className="text-sm text-slate-muted">
            This routine may have been unpublished or removed.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Link
              href="/user/routines"
              className="inline-flex h-10 items-center rounded-xl bg-sage-500 px-4 text-sm font-medium text-white hover:bg-sage-600"
            >
              Back to Routines
            </Link>
            <Link
              href="/user/practice"
              className="inline-flex h-10 items-center rounded-xl border border-border-soft bg-surface px-4 text-sm font-medium text-slate-ink hover:bg-surface-muted"
            >
              Raw Pose Test
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={routine.title}
        description={routine.description}
        badge={<Badge tone="sage">{TYPE_LABEL[routine.type]}</Badge>}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={toggleMute}
              aria-pressed={muted}
            >
              {muted ? (
                <>
                  <VolumeX className="h-4 w-4" />
                  Muted
                </>
              ) : (
                <>
                  <Volume2 className="h-4 w-4" />
                  Voice On
                </>
              )}
            </Button>

            <Link
              href="/user/routines"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-soft bg-surface px-3 text-sm font-medium text-slate-ink transition-colors hover:bg-surface-muted"
            >
              <ArrowLeft className="h-4 w-4" />
              Routines
            </Link>
          </div>
        }
      />

      {routine.benefits && routine.benefits.length > 0 && (
        <BenefitsAccordion benefits={routine.benefits} />
      )}

      {routine.type === "pose_hold" && (
        <PoseHoldPlayer routine={routine} muted={muted} />
      )}

      {routine.type === "rep_exercise" && (
        <RepExercisePlayer routine={routine} muted={muted} />
      )}

      {routine.type === "breathing" && (
        <BreathingPlayer routine={routine} muted={muted} />
      )}

      <div className="text-center">
        <Link
          href="/user/practice"
          className="text-xs text-slate-muted hover:text-slate-ink hover:underline"
        >
          Open raw MediaPipe pose test view
        </Link>
      </div>
    </div>
  );
}
