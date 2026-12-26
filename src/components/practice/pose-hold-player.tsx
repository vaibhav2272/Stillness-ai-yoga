"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, SkipForward } from "lucide-react";
import { CompletionCard } from "@/components/practice/completion-card";
import { PoseTracker, type PoseUpdateData } from "@/components/pose/pose-tracker";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { comparePoseAngles, JOINT_LABELS } from "@/lib/pose-angles";
import { cancelSpeech, speakCue } from "@/lib/speech";
import type {
  JointAngleName,
  JointComparisonStatus,
  PoseAngles,
  RoutineDoc,
} from "@/types/routine";

const STATUS_BADGE: Record<JointComparisonStatus, BadgeTone> = {
  correct: "sage",
  warning: "pending",
  incorrect: "rejected",
};

export interface PoseHoldPlayerProps {
  routine: RoutineDoc;
  muted: boolean;
}

export function PoseHoldPlayer({ routine, muted }: PoseHoldPlayerProps) {
  const poses = routine.poses;
  const [poseIndex, setPoseIndex] = React.useState(0);
  const [angles, setAngles] = React.useState<PoseAngles>({});
  const [holdElapsedMs, setHoldElapsedMs] = React.useState(0);
  const [completed, setCompleted] = React.useState(false);
  const [poseScores, setPoseScores] = React.useState<number[]>([]);
  const [totalSeconds, setTotalSeconds] = React.useState(0);

  const startedAtRef = React.useRef<number>(Date.now());
  const lastFrameAtRef = React.useRef<number | null>(null);
  const scoreSamplesRef = React.useRef<number[]>([]);
  const advancingRef = React.useRef<boolean>(false);
  const mutedRef = React.useRef<boolean>(muted);

  React.useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const currentPose = poses[poseIndex];
  const comparison = React.useMemo(() => {
    if (!currentPose) return null;
    return comparePoseAngles(angles, currentPose.targetAngles, currentPose.toleranceDeg);
  }, [angles, currentPose]);

  const holdGoalMs = (currentPose?.holdSeconds ?? 3) * 1000;
  const holdRatio = Math.min(1, holdElapsedMs / holdGoalMs);

  const advanceToNext = React.useCallback(
    (recordedScore: number) => {
      if (advancingRef.current) return;
      advancingRef.current = true;

      setPoseScores((prev) => [...prev, recordedScore]);
      scoreSamplesRef.current = [];
      setHoldElapsedMs(0);
      lastFrameAtRef.current = null;

      if (poseIndex + 1 >= poses.length) {
        setTotalSeconds((Date.now() - startedAtRef.current) / 1000);
        setCompleted(true);
        speakCue("Practice complete. Well done.", {
          muted: mutedRef.current,
          priority: true,
        });
      } else {
        const nextPose = poses[poseIndex + 1];
        setPoseIndex((idx) => idx + 1);
        speakCue(`Next pose: ${nextPose.name}.`, {
          muted: mutedRef.current,
          priority: true,
        });
      }

      setTimeout(() => {
        advancingRef.current = false;
      }, 250);
    },
    [poseIndex, poses],
  );

  const handlePoseUpdate = React.useCallback(
    (data: PoseUpdateData) => {
      setAngles(data.angles);
      if (!currentPose || completed || advancingRef.current) return;

      const result = comparePoseAngles(
        data.angles,
        currentPose.targetAngles,
        currentPose.toleranceDeg,
      );

      scoreSamplesRef.current.push(result.score);

      // Gentle voice coaching on the single most important adjustment needed.
      const incorrectEntry = Object.values(result.jointResults).find(
        (item) => item.status === "incorrect",
      );
      const warningEntry = Object.values(result.jointResults).find(
        (item) => item.status === "warning",
      );

      if (result.overallMatch) {
        const now = Date.now();
        const delta = lastFrameAtRef.current ? Math.min(400, now - lastFrameAtRef.current) : 120;
        lastFrameAtRef.current = now;

        setHoldElapsedMs((prev) => {
          const next = prev + delta;
          if (next >= holdGoalMs) {
            const samples = scoreSamplesRef.current;
            const avg =
              samples.length > 0
                ? Math.round(samples.reduce((a, b) => a + b, 0) / samples.length)
                : result.score;
            queueMicrotask(() => advanceToNext(avg));
            return holdGoalMs;
          }
          return next;
        });

        speakCue("Great posture, hold steady.", {
          muted: mutedRef.current,
          cooldownMs: 4500,
        });
      } else {
        lastFrameAtRef.current = null;
        // Softly decay hold timer so brief wobbles feel forgiving instead of harsh resets.
        setHoldElapsedMs((prev) => Math.max(0, prev - 80));

        const cue = incorrectEntry?.cue ?? warningEntry?.cue;
        if (cue) {
          speakCue(cue, {
            muted: mutedRef.current,
            cooldownMs: 4200,
          });
        }
      }
    },
    [currentPose, completed, holdGoalMs, advanceToNext],
  );

  React.useEffect(() => {
    return () => cancelSpeech();
  }, []);

  function handleRestart() {
    startedAtRef.current = Date.now();
    lastFrameAtRef.current = null;
    scoreSamplesRef.current = [];
    advancingRef.current = false;
    setPoseIndex(0);
    setHoldElapsedMs(0);
    setPoseScores([]);
    setTotalSeconds(0);
    setCompleted(false);
  }

  if (poses.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-slate-muted">
          This routine has no captured pose keyframes yet.
        </CardContent>
      </Card>
    );
  }

  if (completed) {
    const avgScore =
      poseScores.length > 0
        ? Math.round(poseScores.reduce((a, b) => a + b, 0) / poseScores.length)
        : 100;

    return (
      <CompletionCard
        title={routine.title}
        type="pose_hold"
        durationSeconds={totalSeconds}
        metricLabel="Avg Alignment"
        metricValue={`${avgScore}%`}
        accuracyPercent={avgScore}
        benefit={routine.benefits?.[0]}
        onRestart={handleRestart}
      />
    );
  }

  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - holdRatio);
  const secondsLeft = Math.max(0, Math.ceil((holdGoalMs - holdElapsedMs) / 1000));

  const primaryCue = comparison?.overallMatch
    ? "Beautiful alignment — hold calmly."
    : Object.values(comparison?.jointResults ?? {}).find((r) => r.status === "incorrect")?.cue ??
      Object.values(comparison?.jointResults ?? {}).find((r) => r.status === "warning")?.cue ??
      currentPose.instruction;

  return (
    <div className="space-y-5">
      {/* Progress bar + live confidence badge */}
      <div className="space-y-2 rounded-2xl border border-border-soft bg-surface p-4 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-ink">
            Pose {poseIndex + 1} of {poses.length}: {currentPose.name}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {comparison && (
              <Badge tone={comparison.score >= 85 ? "sage" : comparison.score >= 65 ? "pending" : "slate"}>
                {comparison.score}% Aligned —{" "}
                {comparison.score >= 85
                  ? "Hold steady!"
                  : comparison.score >= 65
                    ? "Keep going!"
                    : "Adjust gently"}
              </Badge>
            )}
            <span className="text-slate-muted">
              Hold {currentPose.holdSeconds}s · ±{currentPose.toleranceDeg}°
            </span>
          </div>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
          <div
            className="h-full rounded-full bg-sage-500 transition-all duration-500"
            style={{ width: `${((poseIndex + holdRatio) / poses.length) * 100}%` }}
          />
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <PoseTracker
          mode="camera"
          jointResults={comparison?.jointResults}
          onPoseUpdate={handlePoseUpdate}
        />

        <div className="space-y-4">
          {/* Hold Progress Ring & Controls */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle>{currentPose.name}</CardTitle>
                <Badge tone={comparison?.overallMatch ? "sage" : "slate"}>
                  {comparison ? `${comparison.score}% match` : "Ready"}
                </Badge>
              </div>
              <CardDescription>{currentPose.instruction}</CardDescription>
            </CardHeader>

            <CardContent className="space-y-5">
              <div className="flex items-center gap-5 rounded-2xl border border-border-soft bg-canvas p-4">
                <div className="relative h-24 w-24 shrink-0">
                  <svg viewBox="0 0 96 96" className="h-24 w-24 -rotate-90">
                    <circle
                      cx="48"
                      cy="48"
                      r={ringRadius}
                      fill="none"
                      stroke="#e2e8f0"
                      strokeWidth="7"
                    />
                    <circle
                      cx="48"
                      cy="48"
                      r={ringRadius}
                      fill="none"
                      stroke={comparison?.overallMatch ? "#5f8d72" : "#94a3b8"}
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      className="transition-all duration-150"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-xl font-semibold text-slate-ink">
                      {secondsLeft}s
                    </span>
                    <span className="text-[10px] text-slate-muted uppercase">
                      Hold
                    </span>
                  </div>
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-medium tracking-wide text-slate-muted uppercase">
                    Live Cue
                  </p>
                  <p className="text-sm font-medium leading-relaxed text-slate-ink">
                    {primaryCue}
                  </p>
                </div>
              </div>

              {/* Per-joint breakdown */}
              {comparison && (
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(comparison.jointResults).map(([joint, res]) => (
                    <div
                      key={joint}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border-soft bg-canvas px-3 py-2 text-xs"
                    >
                      <span className="truncate text-slate-muted">
                        {JOINT_LABELS[joint as JointAngleName]}
                      </span>
                      <Badge tone={STATUS_BADGE[res.status]}>
                        {res.status === "correct" ? "OK" : `${res.diffDeg}°`}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}

              {/* Manual navigation */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={poseIndex === 0}
                  onClick={() => {
                    setPoseIndex((idx) => Math.max(0, idx - 1));
                    setHoldElapsedMs(0);
                    scoreSamplesRef.current = [];
                  }}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => advanceToNext(comparison?.score ?? 0)}
                >
                  {poseIndex + 1 >= poses.length ? (
                    <>
                      Finish Routine
                      <ChevronRight className="h-4 w-4" />
                    </>
                  ) : (
                    <>
                      Skip / Next
                      <SkipForward className="h-4 w-4" />
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
