"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PoseTracker, type PoseUpdateData } from "@/components/pose/pose-tracker";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ALL_JOINT_ANGLES,
  comparePoseAngles,
  JOINT_LABELS,
} from "@/lib/pose-angles";
import { SAMPLE_ROUTINES } from "@/lib/sample-routines";
import type { JointComparisonStatus, PoseAngles } from "@/types/routine";

const SAMPLE_TARGETS: Record<string, { label: string; toleranceDeg: number; angles: PoseAngles }> = {
  none: { label: "Raw angles only", toleranceDeg: 18, angles: {} },
  mountain: {
    label: "Mountain Pose (Tadasana)",
    toleranceDeg: 18,
    angles: {
      leftElbow: 170,
      rightElbow: 170,
      leftShoulder: 18,
      rightShoulder: 18,
      leftHip: 175,
      rightHip: 175,
      leftKnee: 175,
      rightKnee: 175,
      torsoTilt: 5,
    },
  },
  armsUp: {
    label: "Upward Salute (Arms Up)",
    toleranceDeg: 20,
    angles: {
      leftElbow: 168,
      rightElbow: 168,
      leftShoulder: 165,
      rightShoulder: 165,
      torsoTilt: 6,
    },
  },
};

const STATUS_TO_BADGE: Record<JointComparisonStatus, BadgeTone> = {
  correct: "sage",
  warning: "pending",
  incorrect: "rejected",
};

export function RawPoseHarness() {
  const [angles, setAngles] = React.useState<PoseAngles>({});
  const [landmarkCount, setLandmarkCount] = React.useState<number>(0);
  const [sampleKey, setSampleKey] = React.useState<keyof typeof SAMPLE_TARGETS>("none");

  const handlePoseUpdate = React.useCallback((data: PoseUpdateData) => {
    setAngles(data.angles);
    setLandmarkCount(data.landmarks.length);
  }, []);

  const activeTarget = SAMPLE_TARGETS[sampleKey];
  const comparison =
    sampleKey !== "none"
      ? comparePoseAngles(angles, activeTarget.angles, activeTarget.toleranceDeg)
      : null;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        {SAMPLE_ROUTINES.map((routine) => (
          <Link
            key={routine.id}
            href={`/user/practice?routineId=${routine.id}`}
            className="group flex items-center justify-between gap-2 rounded-2xl border border-border-soft bg-surface p-4 shadow-[var(--shadow-card)] transition-colors hover:border-sage-300 hover:bg-sage-50/50"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-ink">
                {routine.title}
              </p>
              <p className="mt-0.5 text-xs text-slate-muted">
                Start guided practice
              </p>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-sage-600 transition-transform group-hover:translate-x-0.5" />
          </Link>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader className="pb-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Raw MediaPipe Test View</CardTitle>
                <CardDescription>
                  No routine selected — preview live 33-point tracking and joint angles below.
                </CardDescription>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-muted">
                <span className="shrink-0 font-medium">Compare:</span>
                <select
                  aria-label="Compare against sample pose"
                  value={sampleKey}
                  onChange={(event) =>
                    setSampleKey(event.target.value as keyof typeof SAMPLE_TARGETS)
                  }
                  className="h-9 cursor-pointer rounded-lg border border-border-soft bg-surface px-2.5 text-xs font-medium text-slate-ink focus:border-sage-500 focus:outline-none"
                >
                  {Object.entries(SAMPLE_TARGETS).map(([key, item]) => (
                    <option key={key} value={key}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </CardHeader>
          <CardContent>
            <PoseTracker
              mode="camera"
              jointResults={comparison?.jointResults}
              onPoseUpdate={handlePoseUpdate}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Live Joint Angles</CardTitle>
              <Badge tone={landmarkCount > 0 ? "sage" : "slate"}>
                {landmarkCount > 0 ? `${landmarkCount} landmarks` : "Idle"}
              </Badge>
            </div>
            <CardDescription>
              Visibility threshold: <code className="rounded bg-surface-muted px-1 py-0.5 text-[11px]">0.5</code>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {ALL_JOINT_ANGLES.map((joint) => {
                const value = angles[joint];
                const status = comparison?.jointResults[joint]?.status;
                return (
                  <div
                    key={joint}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border-soft bg-canvas px-3 py-2"
                  >
                    <span className="truncate text-xs text-slate-muted">
                      {JOINT_LABELS[joint]}
                    </span>
                    <Badge
                      tone={status ? STATUS_TO_BADGE[status] : value !== undefined ? "sage" : "slate"}
                    >
                      {typeof value === "number" ? `${value}°` : "—"}
                    </Badge>
                  </div>
                );
              })}
            </div>

            <pre className="max-h-48 overflow-auto rounded-xl border border-border-soft bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-sage-100">
              {JSON.stringify(angles, null, 2)}
            </pre>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
