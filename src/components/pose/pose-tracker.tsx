"use client";

import * as React from "react";
import {
  FilesetResolver,
  PoseLandmarker,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import {
  AlertCircle,
  Camera,
  CameraOff,
  Loader2,
  RefreshCw,
  SwitchCamera,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_VISIBILITY_THRESHOLD,
  extractPoseAngles,
  POSE_LANDMARK_INDEX,
} from "@/lib/pose-angles";
import { cn } from "@/lib/utils";
import type {
  JointAngleName,
  JointComparisonStatus,
  JointResult,
  PoseAngles,
} from "@/types/routine";

const MEDIAPIPE_WASM_CDN =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const POSE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

type FacingMode = "user" | "environment";

/**
 * Core skeleton connections mapped to optional joint result keys so bone lines
 * automatically shift to sage green / amber / soft rose during pose comparison.
 */
const SKELETON_CONNECTIONS: Array<{
  start: number;
  end: number;
  joints: JointAngleName[];
}> = [
  // Torso
  {
    start: POSE_LANDMARK_INDEX.LEFT_SHOULDER,
    end: POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
    joints: ["torsoTilt"],
  },
  {
    start: POSE_LANDMARK_INDEX.LEFT_HIP,
    end: POSE_LANDMARK_INDEX.RIGHT_HIP,
    joints: ["torsoTilt"],
  },
  {
    start: POSE_LANDMARK_INDEX.LEFT_SHOULDER,
    end: POSE_LANDMARK_INDEX.LEFT_HIP,
    joints: ["torsoTilt", "leftHip", "leftShoulder"],
  },
  {
    start: POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
    end: POSE_LANDMARK_INDEX.RIGHT_HIP,
    joints: ["torsoTilt", "rightHip", "rightShoulder"],
  },
  // Arms
  {
    start: POSE_LANDMARK_INDEX.LEFT_SHOULDER,
    end: POSE_LANDMARK_INDEX.LEFT_ELBOW,
    joints: ["leftShoulder", "leftElbow"],
  },
  {
    start: POSE_LANDMARK_INDEX.LEFT_ELBOW,
    end: POSE_LANDMARK_INDEX.LEFT_WRIST,
    joints: ["leftElbow"],
  },
  {
    start: POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
    end: POSE_LANDMARK_INDEX.RIGHT_ELBOW,
    joints: ["rightShoulder", "rightElbow"],
  },
  {
    start: POSE_LANDMARK_INDEX.RIGHT_ELBOW,
    end: POSE_LANDMARK_INDEX.RIGHT_WRIST,
    joints: ["rightElbow"],
  },
  // Legs
  {
    start: POSE_LANDMARK_INDEX.LEFT_HIP,
    end: POSE_LANDMARK_INDEX.LEFT_KNEE,
    joints: ["leftHip", "leftKnee"],
  },
  {
    start: POSE_LANDMARK_INDEX.LEFT_KNEE,
    end: POSE_LANDMARK_INDEX.LEFT_ANKLE,
    joints: ["leftKnee"],
  },
  {
    start: POSE_LANDMARK_INDEX.RIGHT_HIP,
    end: POSE_LANDMARK_INDEX.RIGHT_KNEE,
    joints: ["rightHip", "rightKnee"],
  },
  {
    start: POSE_LANDMARK_INDEX.RIGHT_KNEE,
    end: POSE_LANDMARK_INDEX.RIGHT_ANKLE,
    joints: ["rightKnee"],
  },
  // Subtle facial & extremity landmarks from MediaPipe's 33-point skeleton
  { start: 0, end: 1, joints: [] },
  { start: 1, end: 2, joints: [] },
  { start: 2, end: 3, joints: [] },
  { start: 3, end: 7, joints: [] },
  { start: 0, end: 4, joints: [] },
  { start: 4, end: 5, joints: [] },
  { start: 5, end: 6, joints: [] },
  { start: 6, end: 8, joints: [] },
  { start: 9, end: 10, joints: [] },
  { start: 15, end: 17, joints: [] },
  { start: 15, end: 19, joints: [] },
  { start: 15, end: 21, joints: [] },
  { start: 16, end: 18, joints: [] },
  { start: 16, end: 20, joints: [] },
  { start: 16, end: 22, joints: [] },
  { start: 27, end: 29, joints: [] },
  { start: 27, end: 31, joints: [] },
  { start: 29, end: 31, joints: [] },
  { start: 28, end: 30, joints: [] },
  { start: 28, end: 32, joints: [] },
  { start: 30, end: 32, joints: [] },
];

const LANDMARK_JOINT_MAP: Partial<Record<number, JointAngleName>> = {
  [POSE_LANDMARK_INDEX.LEFT_ELBOW]: "leftElbow",
  [POSE_LANDMARK_INDEX.RIGHT_ELBOW]: "rightElbow",
  [POSE_LANDMARK_INDEX.LEFT_SHOULDER]: "leftShoulder",
  [POSE_LANDMARK_INDEX.RIGHT_SHOULDER]: "rightShoulder",
  [POSE_LANDMARK_INDEX.LEFT_HIP]: "leftHip",
  [POSE_LANDMARK_INDEX.RIGHT_HIP]: "rightHip",
  [POSE_LANDMARK_INDEX.LEFT_KNEE]: "leftKnee",
  [POSE_LANDMARK_INDEX.RIGHT_KNEE]: "rightKnee",
};

const STATUS_COLORS: Record<JointComparisonStatus, string> = {
  correct: "#5f8d72", // calm sage green
  warning: "#d99a26", // muted amber
  incorrect: "#c95f5f", // soft rose
};

function pickWorstStatus(
  joints: JointAngleName[],
  jointResults?: Record<string, JointResult>,
): JointComparisonStatus | null {
  if (!jointResults || joints.length === 0) return null;
  let worst: JointComparisonStatus | null = null;
  for (const joint of joints) {
    const status = jointResults[joint]?.status;
    if (!status) continue;
    if (status === "incorrect") return "incorrect";
    if (status === "warning") worst = "warning";
    if (status === "correct" && worst === null) worst = "correct";
  }
  return worst;
}

function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[],
  width: number,
  height: number,
  visibilityThreshold: number,
  jointResults?: Record<string, JointResult>,
) {
  ctx.clearRect(0, 0, width, height);

  // Draw bone lines
  ctx.lineCap = "round";
  for (const connection of SKELETON_CONNECTIONS) {
    const start = landmarks[connection.start];
    const end = landmarks[connection.end];
    if (!start || !end) continue;

    const startVis = start.visibility ?? 1;
    const endVis = end.visibility ?? 1;
    if (startVis < visibilityThreshold || endVis < visibilityThreshold) {
      continue;
    }

    const status = pickWorstStatus(connection.joints, jointResults);
    const isMajorJoint = connection.joints.length > 0;

    ctx.beginPath();
    ctx.moveTo(start.x * width, start.y * height);
    ctx.lineTo(end.x * width, end.y * height);
    ctx.lineWidth = isMajorJoint ? Math.max(3, width * 0.005) : 1.75;
    ctx.strokeStyle = status
      ? STATUS_COLORS[status]
      : isMajorJoint
        ? "rgba(255, 255, 255, 0.85)"
        : "rgba(255, 255, 255, 0.45)";
    ctx.stroke();
  }

  // Draw all 33 landmark points
  for (let i = 0; i < landmarks.length; i += 1) {
    const point = landmarks[i];
    if (!point || (point.visibility ?? 1) < visibilityThreshold) continue;

    const mappedJoint = LANDMARK_JOINT_MAP[i];
    const status = mappedJoint ? jointResults?.[mappedJoint]?.status : undefined;
    const radius = mappedJoint ? Math.max(5, width * 0.0075) : 3;

    ctx.beginPath();
    ctx.arc(point.x * width, point.y * height, radius, 0, Math.PI * 2);
    ctx.fillStyle = status
      ? STATUS_COLORS[status]
      : mappedJoint
        ? "#7da68f"
        : "rgba(255, 255, 255, 0.75)";
    ctx.fill();

    if (mappedJoint) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
      ctx.stroke();
    }
  }
}

function getFriendlyCameraError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
      return "Camera access was denied. Please allow camera permissions in your browser settings and try again.";
    }
    if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
      return "No camera was found on this device. Connect a webcam or switch to video mode.";
    }
    if (error.name === "NotReadableError" || error.name === "TrackStartError") {
      return "Your camera is currently in use by another app or browser tab.";
    }
    if (error.name === "SecurityError") {
      return "Camera access requires a secure connection (https:// or localhost).";
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Could not start pose tracking. Please try again.";
}

export interface PoseUpdateData {
  landmarks: NormalizedLandmark[];
  angles: PoseAngles;
}

export interface PoseTrackerProps {
  mode: "camera" | "video";
  /** Required when mode === "video". */
  videoSrc?: string;
  /** Optional joint alignment results to color the skeleton green / amber / rose. */
  jointResults?: Record<string, JointResult>;
  /** Throttled callback fired with raw landmarks and computed joint angles. */
  onPoseUpdate?: (data: PoseUpdateData) => void;
  /** Throttle interval in milliseconds for onPoseUpdate (default: 120ms). */
  updateIntervalMs?: number;
  /** Minimum MediaPipe visibility score (0–1) for drawing & computing joints. */
  visibilityThreshold?: number;
  /** Automatically request camera permission on mount in camera mode. */
  autoStart?: boolean;
  className?: string;
}

export function PoseTracker({
  mode,
  videoSrc,
  jointResults,
  onPoseUpdate,
  updateIntervalMs = 120,
  visibilityThreshold = DEFAULT_VISIBILITY_THRESHOLD,
  autoStart = false,
  className,
}: PoseTrackerProps) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = React.useRef<PoseLandmarker | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const rafRef = React.useRef<number | null>(null);
  const lastVideoTimeRef = React.useRef<number>(-1);
  const lastEmitTimeRef = React.useRef<number>(0);
  const lastTimestampRef = React.useRef<number>(0);

  // Store changing props in refs so the rAF loop stays steady without re-initializing.
  const jointResultsRef = React.useRef(jointResults);
  const onPoseUpdateRef = React.useRef(onPoseUpdate);
  const visibilityRef = React.useRef(visibilityThreshold);
  const intervalRef = React.useRef(updateIntervalMs);

  React.useEffect(() => {
    jointResultsRef.current = jointResults;
  }, [jointResults]);

  React.useEffect(() => {
    onPoseUpdateRef.current = onPoseUpdate;
  }, [onPoseUpdate]);

  React.useEffect(() => {
    visibilityRef.current = visibilityThreshold;
  }, [visibilityThreshold]);

  React.useEffect(() => {
    intervalRef.current = updateIntervalMs;
  }, [updateIntervalMs]);

  const [facingMode, setFacingMode] = React.useState<FacingMode>("user");
  const [modelState, setModelState] = React.useState<"idle" | "loading" | "ready" | "error">("idle");
  const [cameraActive, setCameraActive] = React.useState<boolean>(mode === "video" || autoStart);
  const [streamReady, setStreamReady] = React.useState<boolean>(false);
  const [error, setError] = React.useState<string | null>(null);
  const [initAttempt, setInitAttempt] = React.useState(0);

  const stopCameraStream = React.useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current && mode === "camera") {
      videoRef.current.srcObject = null;
    }
    setStreamReady(false);
  }, [mode]);

  const clearCanvas = React.useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, []);

  // Load MediaPipe PoseLandmarker once (with GPU -> CPU fallback).
  React.useEffect(() => {
    if (mode === "camera" && !cameraActive) {
      return;
    }

    let cancelled = false;

    async function initLandmarker() {
      if (landmarkerRef.current) {
        setModelState("ready");
        return;
      }

      setModelState("loading");
      setError(null);

      try {
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);
        if (cancelled) return;

        let landmarker: PoseLandmarker;
        try {
          landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: POSE_MODEL_URL,
              delegate: "GPU",
            },
            runningMode: "VIDEO",
            numPoses: 1,
            minPoseDetectionConfidence: 0.5,
            minPosePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        } catch {
          // Graceful CPU fallback for browsers without WebGL/GPU delegate support.
          landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: POSE_MODEL_URL,
              delegate: "CPU",
            },
            runningMode: "VIDEO",
            numPoses: 1,
            minPoseDetectionConfidence: 0.5,
            minPosePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        }

        if (cancelled) {
          landmarker.close();
          return;
        }

        landmarkerRef.current = landmarker;
        setModelState("ready");
      } catch (err) {
        if (!cancelled) {
          setModelState("error");
          setError(
            err instanceof Error
              ? `Failed to load AI pose model: ${err.message}`
              : "Failed to load the AI pose tracking model. Check your internet connection and retry.",
          );
        }
      }
    }

    initLandmarker();

    return () => {
      cancelled = true;
    };
  }, [mode, cameraActive, initAttempt]);

  // Start / stop webcam or phone camera stream in camera mode.
  React.useEffect(() => {
    if (mode !== "camera" || !cameraActive) {
      stopCameraStream();
      clearCanvas();
      return;
    }

    let cancelled = false;

    async function startCamera() {
      setError(null);
      setStreamReady(false);

      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Camera access is not supported in this browser or requires https://.");
        setCameraActive(false);
        return;
      }

      try {
        stopCameraStream();
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
          if (!cancelled) {
            setStreamReady(true);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(getFriendlyCameraError(err));
          setCameraActive(false);
        }
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [mode, cameraActive, facingMode, stopCameraStream, clearCanvas]);

  // Sync video mode readiness.
  React.useEffect(() => {
    if (mode !== "video") return;
    setCameraActive(Boolean(videoSrc));
    lastVideoTimeRef.current = -1;
    clearCanvas();
  }, [mode, videoSrc, clearCanvas]);

  // requestAnimationFrame detection & skeleton drawing loop.
  React.useEffect(() => {
    if (modelState !== "ready") return;
    if (mode === "camera" && (!cameraActive || !streamReady)) return;

    const loop = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const landmarker = landmarkerRef.current;

      if (
        video &&
        canvas &&
        landmarker &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
        }

        if (video.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = video.currentTime;

          // Ensure strictly monotonic timestamps for MediaPipe VIDEO mode.
          const now = performance.now();
          const timestampMs =
            now > lastTimestampRef.current ? now : lastTimestampRef.current + 1;
          lastTimestampRef.current = timestampMs;

          try {
            const result = landmarker.detectForVideo(video, timestampMs);
            const ctx = canvas.getContext("2d");

            if (ctx) {
              const landmarks = result.landmarks?.[0];
              if (landmarks) {
                drawSkeleton(
                  ctx,
                  landmarks,
                  canvas.width,
                  canvas.height,
                  visibilityRef.current,
                  jointResultsRef.current,
                );

                if (
                  onPoseUpdateRef.current &&
                  now - lastEmitTimeRef.current >= intervalRef.current
                ) {
                  lastEmitTimeRef.current = now;
                  const angles = extractPoseAngles(landmarks, visibilityRef.current);
                  onPoseUpdateRef.current({ landmarks, angles });
                }
              } else {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
              }
            }
          } catch {
            // Skip occasional transient frame decode errors cleanly.
          }
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [modelState, mode, cameraActive, streamReady]);

  // Final cleanup on component unmount.
  React.useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
        streamRef.current = null;
      }
      if (landmarkerRef.current) {
        landmarkerRef.current.close();
        landmarkerRef.current = null;
      }
    };
  }, []);

  const mirrorView = mode === "camera" && facingMode === "user";

  return (
    <div className={cn("space-y-3", className)}>
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-border-soft bg-slate-900 shadow-[var(--shadow-card)] sm:aspect-video">
        <video
          ref={videoRef}
          src={mode === "video" ? videoSrc : undefined}
          controls={mode === "video"}
          playsInline
          muted={mode === "camera"}
          autoPlay={mode === "camera"}
          crossOrigin={mode === "video" ? "anonymous" : undefined}
          onLoadedMetadata={() => {
            if (mode === "camera" && streamRef.current) setStreamReady(true);
          }}
          onLoadedData={() => {
            if (mode === "video") setStreamReady(true);
          }}
          className={cn(
            "h-full w-full object-contain",
            mirrorView && "scale-x-[-1]",
          )}
        />

        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0 h-full w-full object-contain",
            mirrorView && "scale-x-[-1]",
          )}
        />

        {/* Idle camera prompt */}
        {mode === "camera" && !cameraActive && !error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900/90 px-6 text-center text-white">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-500/20 text-sage-200">
              <Camera className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold">Camera ready for pose tracking</p>
              <p className="max-w-sm text-xs leading-relaxed text-slate-300">
                All pose detection runs locally in your browser using MediaPipe. No video leaves your device.
              </p>
            </div>
            <Button
              type="button"
              onClick={() => setCameraActive(true)}
              className="mt-1"
            >
              <Camera className="h-4 w-4" />
              Start Camera
            </Button>
          </div>
        )}

        {/* Loading overlay */}
        {cameraActive && modelState === "loading" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-slate-900/75 px-6 text-center text-white backdrop-blur-xs">
            <Loader2 className="h-6 w-6 animate-spin text-sage-300" />
            <p className="text-sm font-medium">Loading AI pose model…</p>
            <p className="text-xs text-slate-300">
              Preparing MediaPipe Pose Landmarker in your browser.
            </p>
          </div>
        )}

        {/* Error overlay */}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900/92 px-6 text-center text-white">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-status-rejected-bg/20 text-rose-200">
              <AlertCircle className="h-5 w-5" />
            </div>
            <p className="max-w-md text-sm leading-relaxed text-slate-100">
              {error}
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setError(null);
                setInitAttempt((count) => count + 1);
                if (mode === "camera") {
                  setCameraActive(true);
                }
              }}
            >
              <RefreshCw className="h-4 w-4" />
              Try again
            </Button>
          </div>
        )}

        {/* Live status badge */}
        {cameraActive && modelState === "ready" && !error && (
          <div className="pointer-events-none absolute top-3 left-3 inline-flex items-center gap-2 rounded-full bg-slate-900/65 px-3 py-1 text-xs font-medium text-white backdrop-blur-xs">
            <span className="h-2 w-2 rounded-full bg-sage-300" />
            {mode === "camera" ? "Live tracking" : "Video tracking"}
          </div>
        )}
      </div>

      {/* Controls bar for camera mode */}
      {mode === "camera" && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={cameraActive ? "outline" : "primary"}
              className="min-h-10 px-3.5 sm:min-h-9"
              onClick={() => {
                setError(null);
                setCameraActive((prev) => !prev);
              }}
            >
              {cameraActive ? (
                <>
                  <CameraOff className="h-4 w-4" />
                  Stop Camera
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" />
                  Start Camera
                </>
              )}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-10 px-3.5 sm:min-h-9"
              onClick={() =>
                setFacingMode((prev) => (prev === "user" ? "environment" : "user"))
              }
            >
              <SwitchCamera className="h-4 w-4" />
              {facingMode === "user" ? "Rear Camera" : "Front Camera"}
            </Button>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-slate-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#5f8d72]" />
              Aligned
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#d99a26]" />
              Adjust
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#c95f5f]" />
              Off target
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
