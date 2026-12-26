"use client";

import * as React from "react";
import { Camera, CameraOff, Pause, Play, RotateCcw } from "lucide-react";
import { CompletionCard } from "@/components/practice/completion-card";
import { PoseTracker, type PoseUpdateData } from "@/components/pose/pose-tracker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cancelSpeech, speakCue } from "@/lib/speech";
import type { RoutineDoc } from "@/types/routine";

type BreathPhaseKey = "inhale" | "holdIn" | "exhale" | "holdOut";

interface BreathPhaseDef {
  key: BreathPhaseKey;
  label: string;
  cue: string;
  durationSec: number;
  targetScale: number;
}

const DEFAULT_BREATHING_CONFIG = {
  inhaleSec: 4,
  holdInSec: 4,
  exhaleSec: 4,
  holdOutSec: 4,
  cycles: 5,
  handToNoseCheck: false,
  checkPosture: true,
  postureToleranceDeg: 15,
  voiceCue: "Breathe smoothly and keep your shoulders relaxed.",
};

export interface BreathingPlayerProps {
  routine: RoutineDoc;
  muted: boolean;
}

export function BreathingPlayer({ routine, muted }: BreathingPlayerProps) {
  const config = routine.breathingConfig ?? DEFAULT_BREATHING_CONFIG;

  const phases = React.useMemo<BreathPhaseDef[]>(() => {
    const items: BreathPhaseDef[] = [
      {
        key: "inhale",
        label: "Inhale",
        cue: "Inhale",
        durationSec: Math.max(1, config.inhaleSec),
        targetScale: 1.28,
      },
      {
        key: "holdIn",
        label: "Hold",
        cue: "Hold",
        durationSec: config.holdInSec,
        targetScale: 1.28,
      },
      {
        key: "exhale",
        label: "Exhale",
        cue: "Exhale",
        durationSec: Math.max(1, config.exhaleSec),
        targetScale: 0.78,
      },
      {
        key: "holdOut",
        label: "Relax",
        cue: "Relax",
        durationSec: config.holdOutSec,
        targetScale: 0.78,
      },
    ];
    return items.filter((item) => item.durationSec > 0);
  }, [config]);

  const [running, setRunning] = React.useState(false);
  const [phaseIdx, setPhaseIdx] = React.useState(0);
  const [secondsLeft, setSecondsLeft] = React.useState(phases[0]?.durationSec ?? 4);
  const [cycle, setCycle] = React.useState(1);
  const [completed, setCompleted] = React.useState(false);
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);

  const [showPostureCam, setShowPostureCam] = React.useState(false);
  const [postureReminder, setPostureReminder] = React.useState<string | null>(null);
  const [posturePercent, setPosturePercent] = React.useState<number | null>(null);
  const postureSamplesRef = React.useRef<{ good: number; total: number }>({
    good: 0,
    total: 0,
  });
  const mutedRef = React.useRef(muted);

  React.useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const currentPhase = phases[phaseIdx] ?? phases[0];

  // Speak cue on phase start while running.
  React.useEffect(() => {
    if (!running || completed || !currentPhase) return;
    speakCue(currentPhase.cue, {
      muted: mutedRef.current,
      priority: true,
      rate: 0.88,
    });
  }, [running, completed, phaseIdx, cycle, currentPhase]);

  // 1-second calm timer driving phase countdown and cycle progression.
  React.useEffect(() => {
    if (!running || completed) return;

    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
      setSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;

        const nextPhaseIdx = phaseIdx + 1;
        if (nextPhaseIdx < phases.length) {
          setPhaseIdx(nextPhaseIdx);
          return phases[nextPhaseIdx].durationSec;
        }

        if (cycle >= config.cycles) {
          setRunning(false);
          setCompleted(true);
          speakCue("Breathing session complete. Well done.", {
            muted: mutedRef.current,
            priority: true,
          });
          return 0;
        }

        setCycle((c) => c + 1);
        setPhaseIdx(0);
        return phases[0].durationSec;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [running, completed, phaseIdx, cycle, phases, config.cycles]);

  React.useEffect(() => {
    return () => cancelSpeech();
  }, []);

  const handlePoseUpdate = React.useCallback(
    (data: PoseUpdateData) => {
      const reminders: string[] = [];
      let aligned = true;

      if (config.checkPosture && typeof data.angles.torsoTilt === "number") {
        if (data.angles.torsoTilt > config.postureToleranceDeg) {
          aligned = false;
          reminders.push("Gently lengthen your spine and soften your shoulders.");
        }
      }

      if (config.handToNoseCheck && data.landmarks.length >= 17) {
        const nose = data.landmarks[0];
        const lWrist = data.landmarks[15];
        const rWrist = data.landmarks[16];
        const lDist = nose && lWrist ? Math.hypot(lWrist.x - nose.x, lWrist.y - nose.y) : 1;
        const rDist = nose && rWrist ? Math.hypot(rWrist.x - nose.x, rWrist.y - nose.y) : 1;
        if (Math.min(lDist, rDist) > 0.22) {
          aligned = false;
          reminders.push("Bring your hand lightly near your nose for alternate breathing.");
        }
      }

      if (config.checkPosture || config.handToNoseCheck) {
        postureSamplesRef.current.total += 1;
        if (aligned) postureSamplesRef.current.good += 1;
        setPosturePercent(
          Math.round(
            (postureSamplesRef.current.good / postureSamplesRef.current.total) * 100,
          ),
        );
      }

      setPostureReminder(reminders[0] ?? null);
    },
    [config.checkPosture, config.postureToleranceDeg, config.handToNoseCheck],
  );

  function handleRestart() {
    cancelSpeech();
    postureSamplesRef.current = { good: 0, total: 0 };
    setRunning(false);
    setPhaseIdx(0);
    setCycle(1);
    setSecondsLeft(phases[0]?.durationSec ?? 4);
    setElapsedSeconds(0);
    setCompleted(false);
    setPostureReminder(null);
    setPosturePercent(null);
  }

  const totalSessionSeconds =
    phases.reduce((sum, item) => sum + item.durationSec, 0) * Math.max(1, config.cycles);
  const rhythmPercent = Math.round(
    Math.min(100, (elapsedSeconds / Math.max(1, totalSessionSeconds)) * 100),
  );
  const combinedBreathScore =
    posturePercent !== null
      ? Math.round(rhythmPercent * 0.6 + posturePercent * 0.4)
      : rhythmPercent;

  if (completed) {
    const finalScore =
      posturePercent !== null ? Math.round(100 * 0.6 + posturePercent * 0.4) : 100;
    return (
      <CompletionCard
        title={routine.title}
        type="breathing"
        durationSeconds={elapsedSeconds}
        metricLabel="Cycles Completed"
        metricValue={`${config.cycles} / ${config.cycles}`}
        accuracyPercent={finalScore}
        scoreLabel="Breath Rhythm & Posture"
        benefit={routine.benefits?.[0]}
        note="Stay seated quietly for a moment and let your breath return to its natural rhythm."
        onRestart={handleRestart}
      />
    );
  }

  const circleScale = running ? currentPhase.targetScale : 0.92;
  const transitionMs = running ? currentPhase.durationSec * 1000 : 600;

  return (
    <div className="relative space-y-5">
      <Card className="mx-auto max-w-2xl">
        <CardHeader className="items-center text-center">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge tone="sage">
              Cycle {cycle} / {config.cycles}
            </Badge>
            <Badge tone="slate">
              {config.inhaleSec}-{config.holdInSec}-{config.exhaleSec}-{config.holdOutSec}
            </Badge>
            {(elapsedSeconds > 0 || posturePercent !== null) && (
              <Badge tone={combinedBreathScore >= 85 ? "sage" : "pending"}>
                Rhythm &amp; Posture: {combinedBreathScore}%
              </Badge>
            )}
          </div>
          <CardTitle className="mt-2">{routine.title}</CardTitle>
          <CardDescription>{config.voiceCue}</CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col items-center gap-8 pb-8">
          {/* Calm breathing circle */}
          <div className="relative flex h-64 w-64 items-center justify-center sm:h-72 sm:w-72">
            <div
              className="absolute h-44 w-44 rounded-full bg-sage-100/80 ease-in-out"
              style={{
                transform: `scale(${circleScale * 1.12})`,
                transitionProperty: "transform",
                transitionDuration: `${transitionMs}ms`,
              }}
            />
            <div
              className="absolute h-40 w-40 rounded-full bg-sage-200/70 ease-in-out"
              style={{
                transform: `scale(${circleScale})`,
                transitionProperty: "transform",
                transitionDuration: `${transitionMs}ms`,
              }}
            />
            <div
              className="relative flex h-36 w-36 flex-col items-center justify-center rounded-full bg-sage-500 text-white shadow-[var(--shadow-soft)] ease-in-out"
              style={{
                transform: `scale(${circleScale * 0.92})`,
                transitionProperty: "transform",
                transitionDuration: `${transitionMs}ms`,
              }}
            >
              <span className="text-lg font-medium tracking-wide">
                {running ? currentPhase.label : "Ready"}
              </span>
              <span className="mt-0.5 text-3xl font-semibold tabular-nums">
                {secondsLeft}
              </span>
            </div>
          </div>

          {/* Gentle posture reminder */}
          {showPostureCam && postureReminder && (
            <div className="rounded-full border border-sage-200 bg-sage-50 px-4 py-1.5 text-xs font-medium text-sage-800">
              {postureReminder}
            </div>
          )}

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button
              type="button"
              onClick={() => setRunning((prev) => !prev)}
            >
              {running ? (
                <>
                  <Pause className="h-4 w-4" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  {elapsedSeconds > 0 ? "Resume" : "Begin Session"}
                </>
              )}
            </Button>

            <Button type="button" variant="outline" onClick={handleRestart}>
              <RotateCcw className="h-4 w-4" />
              Reset
            </Button>

            {(config.checkPosture || config.handToNoseCheck) && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setShowPostureCam((prev) => !prev);
                  setPostureReminder(null);
                }}
              >
                {showPostureCam ? (
                  <>
                    <CameraOff className="h-4 w-4" />
                    Hide Posture Check
                  </>
                ) : (
                  <>
                    <Camera className="h-4 w-4" />
                    Posture Check
                  </>
                )}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Optional compact corner camera view for calm posture awareness */}
      {showPostureCam && (
        <div className="mx-auto w-full max-w-xs pb-4 lg:fixed lg:right-6 lg:bottom-6 lg:z-20 lg:w-72 lg:pb-0">
          <div className="rounded-2xl border border-border-soft bg-surface/95 p-2.5 shadow-[var(--shadow-soft)] backdrop-blur-md">
            <p className="mb-2 px-1 text-[11px] font-medium text-slate-muted">
              Gentle posture monitor
            </p>
            <PoseTracker
              mode="camera"
              autoStart
              onPoseUpdate={handlePoseUpdate}
            />
          </div>
        </div>
      )}
    </div>
  );
}
