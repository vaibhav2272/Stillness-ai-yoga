"use client";

import * as React from "react";
import { CheckCircle2, Flag } from "lucide-react";
import { CompletionCard } from "@/components/practice/completion-card";
import { PoseTracker, type PoseUpdateData } from "@/components/pose/pose-tracker";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { JOINT_LABELS } from "@/lib/pose-angles";
import { cancelSpeech, speakCue } from "@/lib/speech";
import type { JointResult, RoutineDoc } from "@/types/routine";

type RepPhase = "ready" | "going_down" | "peak_reached" | "great_rep";

const DEFAULT_REP_CONFIG = {
  primaryJoint: "leftKnee" as const,
  startAngle: 170,
  peakAngle: 95,
  targetReps: 10,
  toleranceDeg: 18,
  instruction: "Move slowly with control through the full range of motion.",
};

export interface RepExercisePlayerProps {
  routine: RoutineDoc;
  muted: boolean;
}

export function RepExercisePlayer({ routine, muted }: RepExercisePlayerProps) {
  const config = routine.repConfig ?? DEFAULT_REP_CONFIG;

  const [reps, setReps] = React.useState(0);
  const [phase, setPhase] = React.useState<RepPhase>("ready");
  const [liveAngle, setLiveAngle] = React.useState<number | undefined>(undefined);
  const [completed, setCompleted] = React.useState(false);
  const [totalSeconds, setTotalSeconds] = React.useState(0);

  const startedAtRef = React.useRef<number>(Date.now());
  const stageRef = React.useRef<"start" | "peak">("start");
  const repsRef = React.useRef<number>(0);
  const mutedRef = React.useRef<boolean>(muted);
  const flashTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  React.useEffect(() => {
    return () => {
      cancelSpeech();
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  // Works for both descending motions (squats: 170 -> 95) and ascending motions (raises: 20 -> 110).
  const isDescending = config.startAngle > config.peakAngle;

  const progressFraction = React.useMemo(() => {
    if (typeof liveAngle !== "number") return 0;
    const span = config.peakAngle - config.startAngle;
    if (span === 0) return 0;
    return Math.max(0, Math.min(1, (liveAngle - config.startAngle) / span));
  }, [liveAngle, config.startAngle, config.peakAngle]);

  const handlePoseUpdate = React.useCallback(
    (data: PoseUpdateData) => {
      if (completed) return;
      const angle = data.angles[config.primaryJoint];
      setLiveAngle(angle);

      if (typeof angle !== "number") return;

      const atPeak = isDescending
        ? angle <= config.peakAngle + config.toleranceDeg
        : angle >= config.peakAngle - config.toleranceDeg;

      const backAtStart = isDescending
        ? angle >= config.startAngle - config.toleranceDeg
        : angle <= config.startAngle + config.toleranceDeg;

      if (stageRef.current === "start") {
        if (atPeak) {
          stageRef.current = "peak";
          setPhase("peak_reached");
          speakCue(isDescending ? "Push back up" : "Lower back down", {
            muted: mutedRef.current,
            priority: true,
          });
        } else if (!backAtStart) {
          setPhase("going_down");
          speakCue(isDescending ? "Go lower" : "Keep lifting", {
            muted: mutedRef.current,
            cooldownMs: 4200,
          });
        }
      } else if (stageRef.current === "peak" && backAtStart) {
        stageRef.current = "start";
        const nextReps = repsRef.current + 1;
        repsRef.current = nextReps;
        setReps(nextReps);
        setPhase("great_rep");

        if (nextReps >= config.targetReps) {
          setTotalSeconds((Date.now() - startedAtRef.current) / 1000);
          setCompleted(true);
          speakCue("Set complete! Great work.", {
            muted: mutedRef.current,
            priority: true,
          });
          return;
        }

        speakCue(`Great rep! ${nextReps} of ${config.targetReps}`, {
          muted: mutedRef.current,
          priority: true,
        });

        if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
        flashTimerRef.current = setTimeout(() => {
          setPhase("ready");
        }, 1200);
      }
    },
    [completed, config, isDescending],
  );

  function handleRestart() {
    startedAtRef.current = Date.now();
    stageRef.current = "start";
    repsRef.current = 0;
    setReps(0);
    setPhase("ready");
    setCompleted(false);
    setTotalSeconds(0);
  }

  if (completed) {
    const completionPct = Math.round(
      Math.min(100, (reps / Math.max(1, config.targetReps)) * 100),
    );
    return (
      <CompletionCard
        title={routine.title}
        type="rep_exercise"
        durationSeconds={totalSeconds}
        metricLabel="Reps Completed"
        metricValue={`${reps} / ${config.targetReps}`}
        accuracyPercent={completionPct}
        scoreLabel="Set Accuracy"
        benefit={routine.benefits?.[0]}
        onRestart={handleRestart}
      />
    );
  }

  const liveProgressPct = Math.round(
    Math.min(100, (reps / Math.max(1, config.targetReps)) * 100),
  );

  const phaseMeta: Record<RepPhase, { label: string; tone: BadgeTone }> = {
    ready: { label: "Ready", tone: "slate" },
    going_down: { label: isDescending ? "Go Lower" : "Lift Higher", tone: "pending" },
    peak_reached: { label: isDescending ? "Push Back Up" : "Return Slowly", tone: "sage" },
    great_rep: { label: "Great Rep!", tone: "sage" },
  };

  const jointResults: Record<string, JointResult> | undefined =
    typeof liveAngle === "number"
      ? {
          [config.primaryJoint]: {
            status:
              phase === "peak_reached" || phase === "great_rep"
                ? "correct"
                : phase === "going_down"
                  ? "warning"
                  : "correct",
            diffDeg: 0,
            cue: phaseMeta[phase].label,
          },
        }
      : undefined;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <PoseTracker
        mode="camera"
        jointResults={jointResults}
        onPoseUpdate={handlePoseUpdate}
      />

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>{JOINT_LABELS[config.primaryJoint]} Tracking</CardTitle>
              <Badge tone={phaseMeta[phase].tone}>
                {phase === "great_rep" && <CheckCircle2 className="h-3.5 w-3.5" />}
                {phaseMeta[phase].label}
              </Badge>
            </div>
            <CardDescription>{config.instruction}</CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            <div className="rounded-2xl border border-border-soft bg-canvas py-6 text-center">
              <div className="mb-2 flex justify-center">
                <Badge tone={liveProgressPct >= 85 ? "sage" : liveProgressPct >= 40 ? "pending" : "slate"}>
                  {liveProgressPct}% Complete — {reps > 0 ? "Keep going!" : "Begin when ready"}
                </Badge>
              </div>
              <p className="text-xs font-medium tracking-widest text-slate-muted uppercase">
                Repetitions
              </p>
              <p className="mt-2 text-5xl font-semibold tracking-tight text-slate-ink">
                {reps}
                <span className="text-2xl font-normal text-slate-muted">
                  {" "}
                  / {config.targetReps}
                </span>
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-muted">
                <span>Start ({config.startAngle}°)</span>
                <span className="font-semibold text-sage-700">
                  Live: {typeof liveAngle === "number" ? `${liveAngle}°` : "—"}
                </span>
                <span>Peak ({config.peakAngle}°)</span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full bg-sage-500 transition-all duration-150"
                  style={{ width: `${progressFraction * 100}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-muted">
                Move from {config.startAngle}° to {config.peakAngle}° and back to count a rep (±{config.toleranceDeg}°).
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-border-soft pt-4">
              <Button type="button" variant="outline" size="sm" onClick={handleRestart}>
                Reset
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setTotalSeconds((Date.now() - startedAtRef.current) / 1000);
                  setCompleted(true);
                }}
              >
                <Flag className="h-4 w-4" />
                Finish Early
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
