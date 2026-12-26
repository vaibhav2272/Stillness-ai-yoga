"use client";

import Link from "next/link";
import { BookOpen, CheckCircle2, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { RoutineBenefit, RoutineType } from "@/types/routine";

export interface CompletionCardProps {
  title: string;
  type: RoutineType;
  durationSeconds: number;
  metricLabel: string;
  metricValue: string;
  /** Final 0–100 Accuracy % (or Breath Rhythm & Posture %). */
  accuracyPercent: number;
  scoreLabel?: string;
  /** Optional single authorized benefit takeaway shown on completion. */
  benefit?: RoutineBenefit;
  note?: string;
  onRestart: () => void;
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export function getConfidenceMessage(percent: number): string {
  if (percent >= 85) {
    return "Outstanding form — you've mastered this session!";
  }
  if (percent >= 65) {
    return "Strong effort — your posture and rhythm are improving every session.";
  }
  return "Great start! Consistency builds accuracy — try one more round.";
}

const TYPE_LABELS: Record<RoutineType, string> = {
  pose_hold: "Yoga Poses",
  rep_exercise: "Rep Exercise",
  breathing: "Breathing",
};

export function CompletionCard({
  title,
  type,
  durationSeconds,
  metricLabel,
  metricValue,
  accuracyPercent,
  scoreLabel,
  benefit,
  note,
  onRestart,
}: CompletionCardProps) {
  const clampedScore = Math.max(0, Math.min(100, Math.round(accuracyPercent)));
  const confidenceMessage = getConfidenceMessage(clampedScore);

  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - clampedScore / 100);
  const ringStroke =
    clampedScore >= 85 ? "#5f8d72" : clampedScore >= 65 ? "#7da68f" : "#d99a26";

  const resolvedScoreLabel =
    scoreLabel ??
    (type === "breathing" ? "Breath Rhythm & Posture" : "Accuracy");

  return (
    <Card className="mx-auto max-w-xl text-center">
      <CardHeader className="items-center pt-8">
        <Badge tone="sage">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {TYPE_LABELS[type]} Complete
        </Badge>
        <CardTitle className="mt-2 text-2xl">{title}</CardTitle>

        {/* Progress Ring for Final Accuracy / Breath Rhythm & Posture % */}
        <div className="relative mt-4 flex h-32 w-32 items-center justify-center">
          <svg viewBox="0 0 112 112" className="h-32 w-32 -rotate-90">
            <circle
              cx="56"
              cy="56"
              r={ringRadius}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="8"
            />
            <circle
              cx="56"
              cy="56"
              r={ringRadius}
              fill="none"
              stroke={ringStroke}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              className="transition-all duration-700"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center px-2">
            <span className="text-3xl font-semibold tracking-tight text-slate-ink">
              {clampedScore}%
            </span>
            <span className="mt-0.5 text-[10px] leading-tight font-medium text-slate-muted uppercase">
              {resolvedScoreLabel}
            </span>
          </div>
        </div>

        <p className="mt-3 max-w-md text-sm font-medium text-sage-800">
          {confidenceMessage}
        </p>
        {note && <CardDescription className="mt-1">{note}</CardDescription>}
      </CardHeader>

      <CardContent className="space-y-5 pb-8">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-border-soft bg-canvas p-4">
            <p className="text-xs font-medium tracking-wide text-slate-muted uppercase">
              Total Duration
            </p>
            <p className="mt-1.5 text-2xl font-semibold text-slate-ink">
              {formatDuration(durationSeconds)}
            </p>
          </div>
          <div className="rounded-2xl border border-border-soft bg-canvas p-4">
            <p className="text-xs font-medium tracking-wide text-slate-muted uppercase">
              {metricLabel}
            </p>
            <p className="mt-1.5 text-2xl font-semibold text-sage-700">
              {metricValue}
            </p>
          </div>
        </div>

        {benefit && (
          <div className="rounded-2xl border border-sage-200 bg-sage-50/70 p-4 text-left">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-sage-700 uppercase">
              <BookOpen className="h-3.5 w-3.5" />
              Authorized Benefit
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-body">
              {benefit.text}
            </p>
            <p className="mt-1 text-[11px] font-medium text-sage-700">
              Source: {benefit.source}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button type="button" onClick={onRestart}>
            <RotateCcw className="h-4 w-4" />
            Practice Again
          </Button>
          <Link
            href="/user/routines"
            className="inline-flex h-11 items-center rounded-xl border border-border-soft bg-surface px-4 text-sm font-medium text-slate-ink transition-colors hover:bg-surface-muted"
          >
            Back to Routines
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
