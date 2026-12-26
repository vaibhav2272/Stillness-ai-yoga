"use client";

import * as React from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  Film,
  Loader2,
  Plus,
  Save,
  Trash2,
  Upload,
  Wind,
} from "lucide-react";
import { FeatureGate } from "@/components/layout/feature-gate";
import { PoseTracker, type PoseUpdateData } from "@/components/pose/pose-tracker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { RoutineWriteInput } from "@/lib/firestore-routines";
import { ALL_JOINT_ANGLES, JOINT_LABELS } from "@/lib/pose-angles";
import { cn } from "@/lib/utils";
import type { UserProfile } from "@/types/auth";
import type {
  BreathingConfig,
  JointAngleName,
  PoseAngles,
  PoseKeyframe,
  RepExerciseConfig,
  RoutineDoc,
  RoutineType,
} from "@/types/routine";

export type BuilderTab = "camera" | "video" | "breathing";

const BREATHING_PRESETS: Array<{
  id: string;
  label: string;
  subtitle: string;
  config: BreathingConfig;
}> = [
  {
    id: "box",
    label: "Box Breathing (4-4-4-4)",
    subtitle: "Steadies focus & calm",
    config: {
      inhaleSec: 4,
      holdInSec: 4,
      exhaleSec: 4,
      holdOutSec: 4,
      cycles: 6,
      handToNoseCheck: false,
      checkPosture: true,
      postureToleranceDeg: 15,
      voiceCue: "Inhale softly, pause in stillness, exhale completely, and rest.",
    },
  },
  {
    id: "478",
    label: "4-7-8 Breathing",
    subtitle: "Deep relaxation & recovery",
    config: {
      inhaleSec: 4,
      holdInSec: 7,
      exhaleSec: 8,
      holdOutSec: 0,
      cycles: 5,
      handToNoseCheck: false,
      checkPosture: true,
      postureToleranceDeg: 15,
      voiceCue: "Breathe in quietly through your nose, hold gently, and release slowly.",
    },
  },
  {
    id: "anulom",
    label: "Anulom Vilom",
    subtitle: "Alternate nostril pranayama",
    config: {
      inhaleSec: 4,
      holdInSec: 2,
      exhaleSec: 4,
      holdOutSec: 0,
      cycles: 8,
      handToNoseCheck: true,
      checkPosture: true,
      postureToleranceDeg: 12,
      voiceCue: "Close the right nostril with your thumb, inhale left, switch gently, exhale right.",
    },
  },
];

const DEFAULT_REP_CONFIG: RepExerciseConfig = {
  primaryJoint: "leftKnee",
  startAngle: 170,
  peakAngle: 90,
  targetReps: 10,
  toleranceDeg: 15,
  instruction: "Lower smoothly with control, then exhale as you press back to start.",
};

const DEFAULT_BREATHING_CONFIG: BreathingConfig = {
  ...BREATHING_PRESETS[0].config,
};

function makeId() {
  return `pose-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface RoutineBuilderProps {
  coach: Pick<UserProfile, "uid" | "name" | "role" | "coachFeatures">;
  defaultTab?: BuilderTab;
  editingRoutine?: RoutineDoc | null;
  onCancelEdit?: () => void;
  onSaveRoutine: (
    input: RoutineWriteInput,
    existingId?: string,
  ) => Promise<void>;
}

export function RoutineBuilder({
  coach,
  defaultTab = "camera",
  editingRoutine = null,
  onCancelEdit,
  onSaveRoutine,
}: RoutineBuilderProps) {
  const [activeTab, setActiveTab] = React.useState<BuilderTab>(defaultTab);
  const [captureMode, setCaptureMode] = React.useState<"pose_hold" | "rep_exercise">("pose_hold");

  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [poses, setPoses] = React.useState<PoseKeyframe[]>([]);
  const [repConfig, setRepConfig] = React.useState<RepExerciseConfig>(DEFAULT_REP_CONFIG);
  const [breathingConfig, setBreathingConfig] = React.useState<BreathingConfig>(
    DEFAULT_BREATHING_CONFIG,
  );

  // Draft keyframe metadata before clicking capture
  const [draftPoseName, setDraftPoseName] = React.useState("");
  const [draftTolerance, setDraftTolerance] = React.useState(15);
  const [draftHoldSeconds, setDraftHoldSeconds] = React.useState(3);
  const [draftInstruction, setDraftInstruction] = React.useState("");
  const [useCountdown, setUseCountdown] = React.useState(true);
  const [countdown, setCountdown] = React.useState<number | null>(null);

  // Live detected angles kept in both ref (for countdown timer) and state (for UI readout)
  const latestAnglesRef = React.useRef<PoseAngles>({});
  const [latestAngles, setLatestAngles] = React.useState<PoseAngles>({});

  // Local video upload URL
  const [videoSrc, setVideoSrc] = React.useState<string | null>(null);
  const [videoFileName, setVideoFileName] = React.useState<string | null>(null);
  const videoUrlRef = React.useRef<string | null>(null);

  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const countdownTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  const clearCountdown = React.useCallback(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
  }, []);

  React.useEffect(() => {
    return () => {
      clearCountdown();
      if (videoUrlRef.current) {
        URL.revokeObjectURL(videoUrlRef.current);
      }
    };
  }, [clearCountdown]);

  // Populate builder when editing an existing routine
  React.useEffect(() => {
    if (!editingRoutine) return;
    setError(null);
    setFeedback(null);
    setTitle(editingRoutine.title);
    setDescription(editingRoutine.description);

    if (editingRoutine.type === "breathing") {
      setActiveTab("breathing");
      setBreathingConfig(editingRoutine.breathingConfig ?? DEFAULT_BREATHING_CONFIG);
    } else {
      setActiveTab(defaultTab === "video" ? "video" : "camera");
      setCaptureMode(editingRoutine.type);
      setPoses(editingRoutine.poses ?? []);
      setRepConfig(editingRoutine.repConfig ?? DEFAULT_REP_CONFIG);
    }
  }, [editingRoutine, defaultTab]);

  const effectiveType: RoutineType =
    activeTab === "breathing" ? "breathing" : captureMode;

  const handlePoseUpdate = React.useCallback((data: PoseUpdateData) => {
    latestAnglesRef.current = data.angles;
    setLatestAngles(data.angles);
  }, []);

  function runWithOptionalCountdown(action: () => void, allowCountdown: boolean) {
    setError(null);
    setFeedback(null);
    clearCountdown();

    if (!allowCountdown || !useCountdown) {
      action();
      return;
    }

    let remaining = 3;
    setCountdown(remaining);
    countdownTimerRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearCountdown();
        action();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  }

  function capturePoseKeyframeNow() {
    const captured = { ...latestAnglesRef.current };
    const count = Object.keys(captured).length;

    if (count === 0) {
      setError(
        "No body landmarks detected yet. Step back so your joints are visible in frame, then capture again.",
      );
      return;
    }

    const nextOrder = poses.length + 1;
    const keyframe: PoseKeyframe = {
      id: makeId(),
      name: draftPoseName.trim() || `Pose ${nextOrder}`,
      order: nextOrder,
      targetAngles: captured,
      toleranceDeg: Math.max(5, Math.min(45, draftTolerance)),
      holdSeconds: Math.max(1, Math.min(120, draftHoldSeconds)),
      instruction: draftInstruction.trim(),
    };

    setPoses((prev) => [...prev, keyframe]);
    setDraftPoseName("");
    setDraftInstruction("");
    setFeedback(`Captured "${keyframe.name}" with ${count} joint angles.`);
  }

  function captureRepAngleNow(slot: "startAngle" | "peakAngle") {
    const angle = latestAnglesRef.current[repConfig.primaryJoint];
    if (typeof angle !== "number") {
      setError(
        `${JOINT_LABELS[repConfig.primaryJoint]} is not currently visible. Adjust your framing and try again.`,
      );
      return;
    }

    setRepConfig((prev) => ({ ...prev, [slot]: angle }));
    setFeedback(
      `Captured ${slot === "startAngle" ? "Start" : "Peak / Bottom"} angle for ${JOINT_LABELS[repConfig.primaryJoint]}: ${angle}°.`,
    );
  }

  function handleVideoFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
    }
    const nextUrl = URL.createObjectURL(file);
    videoUrlRef.current = nextUrl;
    setVideoSrc(nextUrl);
    setVideoFileName(file.name);
    latestAnglesRef.current = {};
    setLatestAngles({});
    setError(null);
    setFeedback(`Loaded "${file.name}". Scrub/pause on a pose and capture frame angles.`);
  }

  function updatePose(id: string, patch: Partial<PoseKeyframe>) {
    setPoses((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function removePose(id: string) {
    setPoses((prev) =>
      prev
        .filter((item) => item.id !== id)
        .map((item, idx) => ({ ...item, order: idx + 1 })),
    );
  }

  function movePose(index: number, direction: -1 | 1) {
    setPoses((prev) => {
      const next = [...prev];
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= next.length) return prev;
      [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
      return next.map((item, idx) => ({ ...item, order: idx + 1 }));
    });
  }

  function resetForm() {
    setTitle("");
    setDescription("");
    setPoses([]);
    setRepConfig(DEFAULT_REP_CONFIG);
    setBreathingConfig(DEFAULT_BREATHING_CONFIG);
    setDraftPoseName("");
    setDraftInstruction("");
    onCancelEdit?.();
  }

  async function handleSave(isPublished: boolean) {
    setError(null);
    setFeedback(null);

    if (!title.trim()) {
      setError("Please enter a routine title before saving.");
      return;
    }

    if (effectiveType === "pose_hold" && poses.length === 0) {
      setError("Capture at least one pose keyframe before saving a Pose Hold routine.");
      return;
    }

    const input: RoutineWriteInput = {
      title: title.trim(),
      description: description.trim(),
      type: effectiveType,
      coachId: coach.uid,
      coachName: coach.name,
      isPublished,
      poses: effectiveType === "pose_hold" ? poses : [],
      repConfig: effectiveType === "rep_exercise" ? repConfig : undefined,
      breathingConfig: effectiveType === "breathing" ? breathingConfig : undefined,
    };

    setSaving(true);
    try {
      await onSaveRoutine(input, editingRoutine?.id);
      setFeedback(
        editingRoutine
          ? `Updated "${input.title}".`
          : isPublished
            ? `Published "${input.title}".`
            : `Saved "${input.title}" as draft.`,
      );
      if (!editingRoutine) {
        resetForm();
      } else {
        onCancelEdit?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save routine.");
    } finally {
      setSaving(false);
    }
  }

  const totalBreathSeconds =
    (breathingConfig.inhaleSec +
      breathingConfig.holdInSec +
      breathingConfig.exhaleSec +
      breathingConfig.holdOutSec) *
    breathingConfig.cycles;

  const detectedCount = Object.keys(latestAngles).length;

  return (
    <Card>
      <CardHeader className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>
              {editingRoutine ? `Edit: ${editingRoutine.title}` : "Create Routine"}
            </CardTitle>
            <CardDescription>
              Capture poses with live camera or video upload, or compose a guided breathing session.
            </CardDescription>
          </div>
          {editingRoutine && (
            <Button type="button" variant="ghost" size="sm" onClick={resetForm}>
              Cancel edit
            </Button>
          )}
        </div>

        {/* Routine Metadata */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="routine-title" className="text-xs font-medium text-slate-body">
              Routine title
            </label>
            <Input
              id="routine-title"
              placeholder="e.g. Morning Surya Namaskar Flow"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="routine-desc" className="text-xs font-medium text-slate-body">
              Short description
            </label>
            <Input
              id="routine-desc"
              placeholder="Gentle full-body awakening sequence"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="flex flex-wrap gap-2 rounded-2xl border border-border-soft bg-canvas p-1.5">
          {[
            { id: "camera" as const, label: "Live Camera", icon: Camera },
            { id: "video" as const, label: "Video Upload", icon: Film },
            { id: "breathing" as const, label: "Guided Breathing", icon: Wind },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  clearCountdown();
                  setActiveTab(tab.id);
                  setError(null);
                  setFeedback(null);
                }}
                className={cn(
                  "inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium transition-colors whitespace-nowrap",
                  active
                    ? "bg-surface text-sage-800 shadow-xs ring-1 ring-border-soft"
                    : "text-slate-muted hover:text-slate-ink",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Sub-mode toggle for Camera / Video */}
        {activeTab !== "breathing" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-soft bg-canvas px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-muted">Routine type:</span>
              <button
                type="button"
                onClick={() => setCaptureMode("pose_hold")}
                className={cn(
                  "h-8 cursor-pointer rounded-lg px-3 text-xs font-medium transition-colors",
                  captureMode === "pose_hold"
                    ? "bg-sage-500 text-white"
                    : "bg-surface text-slate-body ring-1 ring-border-soft hover:bg-surface-muted",
                )}
              >
                Pose Hold (Yoga)
              </button>
              <button
                type="button"
                onClick={() => setCaptureMode("rep_exercise")}
                className={cn(
                  "h-8 cursor-pointer rounded-lg px-3 text-xs font-medium transition-colors",
                  captureMode === "rep_exercise"
                    ? "bg-sage-500 text-white"
                    : "bg-surface text-slate-body ring-1 ring-border-soft hover:bg-surface-muted",
                )}
              >
                Rep Exercise (Dynamic)
              </button>
            </div>

            {activeTab === "camera" && (
              <div className="flex items-center gap-2.5 text-xs text-slate-body">
                <span>3s countdown</span>
                <Switch
                  checked={useCountdown}
                  onCheckedChange={setUseCountdown}
                  label="Toggle 3-second capture countdown"
                />
              </div>
            )}
          </div>
        )}

        {/* Mode A: Live Camera Capture */}
        {activeTab === "camera" && (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="space-y-3">
              <PoseTracker mode="camera" onPoseUpdate={handlePoseUpdate} />
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-muted">
                <Badge tone={detectedCount > 0 ? "sage" : "slate"}>
                  {detectedCount} joints visible
                </Badge>
                {countdown !== null && (
                  <Badge tone="pending">Capturing in {countdown}…</Badge>
                )}
              </div>
            </div>

            <div className="space-y-4">
              {captureMode === "pose_hold" ? (
                <div className="space-y-3 rounded-2xl border border-border-soft bg-canvas p-4">
                  <h4 className="text-sm font-semibold text-slate-ink">
                    Capture Pose Keyframe
                  </h4>
                  <div className="space-y-1.5">
                    <label htmlFor="cam-pose-name" className="text-xs font-medium text-slate-body">
                      Pose name
                    </label>
                    <Input
                      id="cam-pose-name"
                      placeholder="e.g. Warrior II"
                      value={draftPoseName}
                      onChange={(event) => setDraftPoseName(event.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1.5">
                      <label htmlFor="cam-tolerance" className="text-xs font-medium text-slate-body">
                        Tolerance (±°)
                      </label>
                      <Input
                        id="cam-tolerance"
                        type="number"
                        min={5}
                        max={45}
                        value={draftTolerance}
                        onChange={(event) => setDraftTolerance(Number(event.target.value) || 15)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="cam-hold" className="text-xs font-medium text-slate-body">
                        Hold (seconds)
                      </label>
                      <Input
                        id="cam-hold"
                        type="number"
                        min={1}
                        max={120}
                        value={draftHoldSeconds}
                        onChange={(event) => setDraftHoldSeconds(Number(event.target.value) || 3)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cam-instruction" className="text-xs font-medium text-slate-body">
                      Breathing / alignment cue (optional)
                    </label>
                    <Input
                      id="cam-instruction"
                      placeholder="Soften shoulders and gaze over front fingertips"
                      value={draftInstruction}
                      onChange={(event) => setDraftInstruction(event.target.value)}
                    />
                  </div>
                  <Button
                    type="button"
                    disabled={countdown !== null}
                    onClick={() => runWithOptionalCountdown(capturePoseKeyframeNow, true)}
                    className="w-full"
                  >
                    <Plus className="h-4 w-4" />
                    {countdown !== null
                      ? `Hold steady (${countdown})…`
                      : "Capture Pose Keyframe"}
                  </Button>
                </div>
              ) : (
                <RepExercisePanel
                  repConfig={repConfig}
                  onChange={setRepConfig}
                  liveAngle={latestAngles[repConfig.primaryJoint]}
                  countdown={countdown}
                  onCaptureStart={() =>
                    runWithOptionalCountdown(() => captureRepAngleNow("startAngle"), true)
                  }
                  onCapturePeak={() =>
                    runWithOptionalCountdown(() => captureRepAngleNow("peakAngle"), true)
                  }
                />
              )}
            </div>
          </div>
        )}

        {/* Mode B: Video Upload Capture (gated by canUploadVideos) */}
        {activeTab === "video" && (
          <FeatureGate
            user={coach}
            feature="canUploadVideos"
            featureLabel="Video Upload Capture"
          >
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div className="space-y-3">
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-sage-300 bg-sage-50/50 px-4 py-3 text-sm transition-colors hover:bg-sage-50">
                  <span className="flex items-center gap-2.5 text-sage-800">
                    <Upload className="h-4 w-4 shrink-0" />
                    <span className="truncate font-medium">
                      {videoFileName ?? "Choose a local practice video (.mp4, .mov, .webm)"}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-lg bg-surface px-2.5 py-1 text-xs font-medium text-sage-700 ring-1 ring-sage-200">
                    Browse
                  </span>
                  <input
                    type="file"
                    accept="video/*"
                    onChange={handleVideoFileChange}
                    className="sr-only"
                  />
                </label>

                {videoSrc ? (
                  <PoseTracker
                    mode="video"
                    videoSrc={videoSrc}
                    onPoseUpdate={handlePoseUpdate}
                  />
                ) : (
                  <div className="flex aspect-video items-center justify-center rounded-2xl border border-dashed border-border-soft bg-canvas px-6 text-center text-sm text-slate-muted">
                    Upload a video above to scrub frame-by-frame and capture joint angles directly in your browser.
                  </div>
                )}

                <Badge tone={detectedCount > 0 ? "sage" : "slate"}>
                  {detectedCount} joints visible in current frame
                </Badge>
              </div>

              <div className="space-y-4">
                {captureMode === "pose_hold" ? (
                  <div className="space-y-3 rounded-2xl border border-border-soft bg-canvas p-4">
                    <h4 className="text-sm font-semibold text-slate-ink">
                      Capture Frame Angles
                    </h4>
                    <div className="space-y-1.5">
                      <label htmlFor="vid-pose-name" className="text-xs font-medium text-slate-body">
                        Pose name
                      </label>
                      <Input
                        id="vid-pose-name"
                        placeholder="e.g. Downward Dog"
                        value={draftPoseName}
                        onChange={(event) => setDraftPoseName(event.target.value)}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1.5">
                        <label htmlFor="vid-tolerance" className="text-xs font-medium text-slate-body">
                          Tolerance (±°)
                        </label>
                        <Input
                          id="vid-tolerance"
                          type="number"
                          min={5}
                          max={45}
                          value={draftTolerance}
                          onChange={(event) => setDraftTolerance(Number(event.target.value) || 15)}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="vid-hold" className="text-xs font-medium text-slate-body">
                          Hold (seconds)
                        </label>
                        <Input
                          id="vid-hold"
                          type="number"
                          min={1}
                          max={120}
                          value={draftHoldSeconds}
                          onChange={(event) => setDraftHoldSeconds(Number(event.target.value) || 3)}
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="vid-instruction" className="text-xs font-medium text-slate-body">
                        Breathing / alignment cue (optional)
                      </label>
                      <Input
                        id="vid-instruction"
                        placeholder="Press palms down and lengthen your spine"
                        value={draftInstruction}
                        onChange={(event) => setDraftInstruction(event.target.value)}
                      />
                    </div>
                    <Button
                      type="button"
                      disabled={!videoSrc}
                      onClick={() => runWithOptionalCountdown(capturePoseKeyframeNow, false)}
                      className="w-full"
                    >
                      <Plus className="h-4 w-4" />
                      Capture Frame Angles
                    </Button>
                  </div>
                ) : (
                  <RepExercisePanel
                    repConfig={repConfig}
                    onChange={setRepConfig}
                    liveAngle={latestAngles[repConfig.primaryJoint]}
                    countdown={null}
                    onCaptureStart={() =>
                      runWithOptionalCountdown(() => captureRepAngleNow("startAngle"), false)
                    }
                    onCapturePeak={() =>
                      runWithOptionalCountdown(() => captureRepAngleNow("peakAngle"), false)
                    }
                  />
                )}
              </div>
            </div>
          </FeatureGate>
        )}

        {/* Mode C: Guided Breathing Builder */}
        {activeTab === "breathing" && (
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-body">Quick presets</p>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {BREATHING_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setBreathingConfig({ ...preset.config });
                      if (!title.trim()) setTitle(preset.label);
                    }}
                    className="cursor-pointer rounded-xl border border-border-soft bg-canvas p-3.5 text-left transition-colors hover:border-sage-300 hover:bg-sage-50/60"
                  >
                    <p className="text-sm font-semibold text-slate-ink">
                      {preset.label}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-muted">
                      {preset.subtitle}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-5">
              {(
                [
                  ["inhaleSec", "Inhale (s)"],
                  ["holdInSec", "Hold In (s)"],
                  ["exhaleSec", "Exhale (s)"],
                  ["holdOutSec", "Hold Out (s)"],
                  ["cycles", "Cycles"],
                ] as const
              ).map(([field, label]) => (
                <div key={field} className="space-y-1.5">
                  <label htmlFor={`breath-${field}`} className="text-xs font-medium text-slate-body">
                    {label}
                  </label>
                  <Input
                    id={`breath-${field}`}
                    type="number"
                    min={field === "cycles" || field === "inhaleSec" || field === "exhaleSec" ? 1 : 0}
                    max={field === "cycles" ? 60 : 30}
                    value={breathingConfig[field]}
                    onChange={(event) =>
                      setBreathingConfig((prev) => ({
                        ...prev,
                        [field]: Math.max(0, Number(event.target.value) || 0),
                      }))
                    }
                  />
                </div>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="breath-cue" className="text-xs font-medium text-slate-body">
                  Voice cue text
                </label>
                <Input
                  id="breath-cue"
                  value={breathingConfig.voiceCue}
                  onChange={(event) =>
                    setBreathingConfig((prev) => ({ ...prev, voiceCue: event.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="breath-tol" className="text-xs font-medium text-slate-body">
                  Posture tolerance (±°)
                </label>
                <Input
                  id="breath-tol"
                  type="number"
                  min={5}
                  max={35}
                  value={breathingConfig.postureToleranceDeg}
                  onChange={(event) =>
                    setBreathingConfig((prev) => ({
                      ...prev,
                      postureToleranceDeg: Number(event.target.value) || 15,
                    }))
                  }
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-4 rounded-xl border border-border-soft bg-canvas px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-ink">
                    Check upright posture &amp; shoulders
                  </p>
                  <p className="text-xs text-slate-muted">
                    Uses torsoTilt during seated breathing.
                  </p>
                </div>
                <Switch
                  checked={breathingConfig.checkPosture}
                  onCheckedChange={(checked) =>
                    setBreathingConfig((prev) => ({ ...prev, checkPosture: checked }))
                  }
                  label="Check upright posture and shoulders"
                />
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-border-soft bg-canvas px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-ink">
                    Track hand-to-nose
                  </p>
                  <p className="text-xs text-slate-muted">
                    Ideal for alternate nostril (Anulom Vilom).
                  </p>
                </div>
                <Switch
                  checked={breathingConfig.handToNoseCheck}
                  onCheckedChange={(checked) =>
                    setBreathingConfig((prev) => ({ ...prev, handToNoseCheck: checked }))
                  }
                  label="Track hand-to-nose"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-muted">
              <Badge tone="sage">
                Pattern: {breathingConfig.inhaleSec}-{breathingConfig.holdInSec}-{breathingConfig.exhaleSec}-{breathingConfig.holdOutSec}
              </Badge>
              <Badge tone="slate">
                Total duration: {Math.floor(totalBreathSeconds / 60)}m {totalBreathSeconds % 60}s
              </Badge>
            </div>
          </div>
        )}

        {/* Captured Pose Keyframe List (pose_hold only) */}
        {effectiveType === "pose_hold" && poses.length > 0 && (
          <div className="space-y-3 border-t border-border-soft pt-5">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-ink">
                Captured Keyframes ({poses.length})
              </h4>
              <span className="text-xs text-slate-muted">
                Edit names, tolerance, or hold durations inline.
              </span>
            </div>

            <div className="space-y-2.5">
              {poses.map((pose, index) => (
                <div
                  key={pose.id}
                  className="rounded-xl border border-border-soft bg-canvas p-3.5"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sage-100 text-xs font-semibold text-sage-800">
                      {pose.order}
                    </span>
                    <div className="grid flex-1 gap-2 sm:grid-cols-[minmax(0,1.4fr)_84px_84px]">
                      <Input
                        aria-label={`Pose ${pose.order} name`}
                        value={pose.name}
                        onChange={(event) =>
                          updatePose(pose.id, { name: event.target.value })
                        }
                        className="h-9 text-xs"
                      />
                      <Input
                        aria-label={`Pose ${pose.order} tolerance`}
                        type="number"
                        min={5}
                        max={45}
                        value={pose.toleranceDeg}
                        onChange={(event) =>
                          updatePose(pose.id, {
                            toleranceDeg: Number(event.target.value) || 15,
                          })
                        }
                        className="h-9 text-xs"
                        title="Tolerance (± degrees)"
                      />
                      <Input
                        aria-label={`Pose ${pose.order} hold seconds`}
                        type="number"
                        min={1}
                        max={120}
                        value={pose.holdSeconds}
                        onChange={(event) =>
                          updatePose(pose.id, {
                            holdSeconds: Number(event.target.value) || 3,
                          })
                        }
                        className="h-9 text-xs"
                        title="Hold duration (seconds)"
                      />
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={index === 0}
                        aria-label="Move pose up"
                        onClick={() => movePose(index, -1)}
                        className="h-8 w-8"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={index === poses.length - 1}
                        aria-label="Move pose down"
                        onClick={() => movePose(index, 1)}
                        className="h-8 w-8"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Remove pose"
                        onClick={() => removePose(pose.id)}
                        className="h-8 w-8 text-status-rejected-fg hover:bg-status-rejected-bg"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5 pl-0 sm:pl-10">
                    {Object.entries(pose.targetAngles).map(([joint, deg]) => (
                      <Badge key={joint} tone="slate" className="text-[11px]">
                        {JOINT_LABELS[joint as JointAngleName]}: {deg}°
                      </Badge>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Feedback & Errors */}
        {feedback && (
          <div className="flex items-start gap-2 rounded-xl border border-sage-200 bg-sage-50 px-3.5 py-2.5 text-xs text-sage-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sage-600" />
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-status-rejected-border bg-status-rejected-bg px-3.5 py-2.5 text-xs text-status-rejected-fg"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Save Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border-soft pt-5">
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => handleSave(false)}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {editingRoutine ? "Save Draft Changes" : "Save as Draft"}
          </Button>
          <Button
            type="button"
            disabled={saving}
            onClick={() => handleSave(true)}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingRoutine ? "Save & Publish" : "Publish Routine"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

interface RepExercisePanelProps {
  repConfig: RepExerciseConfig;
  onChange: (next: RepExerciseConfig) => void;
  liveAngle?: number;
  countdown: number | null;
  onCaptureStart: () => void;
  onCapturePeak: () => void;
}

function RepExercisePanel({
  repConfig,
  onChange,
  liveAngle,
  countdown,
  onCaptureStart,
  onCapturePeak,
}: RepExercisePanelProps) {
  return (
    <div className="space-y-3.5 rounded-2xl border border-border-soft bg-canvas p-4">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-ink">
          Rep Exercise Thresholds
        </h4>
        <Badge tone={typeof liveAngle === "number" ? "sage" : "slate"}>
          {typeof liveAngle === "number" ? `Live: ${liveAngle}°` : "Joint hidden"}
        </Badge>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="rep-joint" className="text-xs font-medium text-slate-body">
          Primary joint
        </label>
        <select
          id="rep-joint"
          value={repConfig.primaryJoint}
          onChange={(event) =>
            onChange({
              ...repConfig,
              primaryJoint: event.target.value as JointAngleName,
            })
          }
          className="flex h-11 w-full cursor-pointer rounded-xl border border-border-soft bg-surface px-3 text-sm text-slate-ink focus:border-sage-500 focus:outline-none"
        >
          {ALL_JOINT_ANGLES.map((joint) => (
            <option key={joint} value={joint}>
              {JOINT_LABELS[joint]}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1.5">
          <label htmlFor="rep-start" className="text-xs font-medium text-slate-body">
            Start angle (°)
          </label>
          <Input
            id="rep-start"
            type="number"
            min={0}
            max={180}
            value={repConfig.startAngle}
            onChange={(event) =>
              onChange({ ...repConfig, startAngle: Number(event.target.value) || 0 })
            }
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={countdown !== null}
            onClick={onCaptureStart}
            className="w-full"
          >
            Capture Start
          </Button>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="rep-peak" className="text-xs font-medium text-slate-body">
            Peak / Bottom (°)
          </label>
          <Input
            id="rep-peak"
            type="number"
            min={0}
            max={180}
            value={repConfig.peakAngle}
            onChange={(event) =>
              onChange({ ...repConfig, peakAngle: Number(event.target.value) || 0 })
            }
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={countdown !== null}
            onClick={onCapturePeak}
            className="w-full"
          >
            Capture Peak
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1.5">
          <label htmlFor="rep-target" className="text-xs font-medium text-slate-body">
            Target reps
          </label>
          <Input
            id="rep-target"
            type="number"
            min={1}
            max={200}
            value={repConfig.targetReps}
            onChange={(event) =>
              onChange({ ...repConfig, targetReps: Math.max(1, Number(event.target.value) || 1) })
            }
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="rep-tolerance" className="text-xs font-medium text-slate-body">
            Tolerance (±°)
          </label>
          <Input
            id="rep-tolerance"
            type="number"
            min={5}
            max={45}
            value={repConfig.toleranceDeg}
            onChange={(event) =>
              onChange({ ...repConfig, toleranceDeg: Number(event.target.value) || 15 })
            }
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="rep-cue" className="text-xs font-medium text-slate-body">
          Coaching cue
        </label>
        <Input
          id="rep-cue"
          value={repConfig.instruction}
          onChange={(event) =>
            onChange({ ...repConfig, instruction: event.target.value })
          }
        />
      </div>
    </div>
  );
}
