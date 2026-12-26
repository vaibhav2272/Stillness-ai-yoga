import type {
  JointAngleName,
  JointComparisonStatus,
  JointResult,
  PoseAngles,
  PoseComparisonResult,
} from "@/types/routine";

export interface LandmarkPoint {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export const DEFAULT_VISIBILITY_THRESHOLD = 0.5;

/**
 * Standard MediaPipe Pose 33-landmark indices used for angle calculations.
 */
export const POSE_LANDMARK_INDEX = {
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
} as const;

export const JOINT_LABELS: Record<JointAngleName, string> = {
  leftElbow: "Left Elbow",
  rightElbow: "Right Elbow",
  leftShoulder: "Left Shoulder",
  rightShoulder: "Right Shoulder",
  leftHip: "Left Hip",
  rightHip: "Right Hip",
  leftKnee: "Left Knee",
  rightKnee: "Right Knee",
  torsoTilt: "Torso Tilt",
};

export const ALL_JOINT_ANGLES: JointAngleName[] = [
  "leftElbow",
  "rightElbow",
  "leftShoulder",
  "rightShoulder",
  "leftHip",
  "rightHip",
  "leftKnee",
  "rightKnee",
  "torsoTilt",
];

/** Maps each joint angle to its primary vertex landmark index for canvas coloring. */
export const JOINT_VERTEX_INDEX: Partial<Record<JointAngleName, number>> = {
  leftElbow: POSE_LANDMARK_INDEX.LEFT_ELBOW,
  rightElbow: POSE_LANDMARK_INDEX.RIGHT_ELBOW,
  leftShoulder: POSE_LANDMARK_INDEX.LEFT_SHOULDER,
  rightShoulder: POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
  leftHip: POSE_LANDMARK_INDEX.LEFT_HIP,
  rightHip: POSE_LANDMARK_INDEX.RIGHT_HIP,
  leftKnee: POSE_LANDMARK_INDEX.LEFT_KNEE,
  rightKnee: POSE_LANDMARK_INDEX.RIGHT_KNEE,
};

function isVisible(
  landmark: LandmarkPoint | undefined,
  threshold: number,
): landmark is LandmarkPoint {
  if (!landmark) return false;
  if (typeof landmark.visibility === "number") {
    return landmark.visibility >= threshold;
  }
  return true;
}

/**
 * Computes the 2D angle (in degrees, 0–180°) formed at vertex `b` by rays b→a and b→c
 * using the vector dot product with `Math.acos` clamped to [-1, 1].
 */
export function calculateAngle(
  a: LandmarkPoint,
  b: LandmarkPoint,
  c: LandmarkPoint,
): number {
  const abX = a.x - b.x;
  const abY = a.y - b.y;
  const cbX = c.x - b.x;
  const cbY = c.y - b.y;

  const magAB = Math.hypot(abX, abY);
  const magCB = Math.hypot(cbX, cbY);

  if (magAB === 0 || magCB === 0) {
    return 0;
  }

  const dot = abX * cbX + abY * cbY;
  const cosTheta = Math.max(-1, Math.min(1, dot / (magAB * magCB)));
  const radians = Math.acos(cosTheta);
  return Math.round((radians * 180) / Math.PI);
}

/**
 * Extracts normalized 2D joint angles from MediaPipe's 33 pose landmarks.
 * Joints with any landmark below `visibilityThreshold` are omitted cleanly.
 */
export function extractPoseAngles(
  landmarks: LandmarkPoint[],
  visibilityThreshold = DEFAULT_VISIBILITY_THRESHOLD,
): PoseAngles {
  const angles: PoseAngles = {};

  if (landmarks.length < 29) {
    return angles;
  }

  const trySetAngle = (
    name: JointAngleName,
    iA: number,
    iB: number,
    iC: number,
  ) => {
    const a = landmarks[iA];
    const b = landmarks[iB];
    const c = landmarks[iC];
    if (
      isVisible(a, visibilityThreshold) &&
      isVisible(b, visibilityThreshold) &&
      isVisible(c, visibilityThreshold)
    ) {
      angles[name] = calculateAngle(a, b, c);
    }
  };

  // Elbows (shoulder → elbow → wrist)
  trySetAngle(
    "leftElbow",
    POSE_LANDMARK_INDEX.LEFT_SHOULDER,
    POSE_LANDMARK_INDEX.LEFT_ELBOW,
    POSE_LANDMARK_INDEX.LEFT_WRIST,
  );
  trySetAngle(
    "rightElbow",
    POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
    POSE_LANDMARK_INDEX.RIGHT_ELBOW,
    POSE_LANDMARK_INDEX.RIGHT_WRIST,
  );

  // Shoulders (elbow → shoulder → hip)
  trySetAngle(
    "leftShoulder",
    POSE_LANDMARK_INDEX.LEFT_ELBOW,
    POSE_LANDMARK_INDEX.LEFT_SHOULDER,
    POSE_LANDMARK_INDEX.LEFT_HIP,
  );
  trySetAngle(
    "rightShoulder",
    POSE_LANDMARK_INDEX.RIGHT_ELBOW,
    POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
    POSE_LANDMARK_INDEX.RIGHT_HIP,
  );

  // Hips (shoulder → hip → knee)
  trySetAngle(
    "leftHip",
    POSE_LANDMARK_INDEX.LEFT_SHOULDER,
    POSE_LANDMARK_INDEX.LEFT_HIP,
    POSE_LANDMARK_INDEX.LEFT_KNEE,
  );
  trySetAngle(
    "rightHip",
    POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
    POSE_LANDMARK_INDEX.RIGHT_HIP,
    POSE_LANDMARK_INDEX.RIGHT_KNEE,
  );

  // Knees (hip → knee → ankle)
  trySetAngle(
    "leftKnee",
    POSE_LANDMARK_INDEX.LEFT_HIP,
    POSE_LANDMARK_INDEX.LEFT_KNEE,
    POSE_LANDMARK_INDEX.LEFT_ANKLE,
  );
  trySetAngle(
    "rightKnee",
    POSE_LANDMARK_INDEX.RIGHT_HIP,
    POSE_LANDMARK_INDEX.RIGHT_KNEE,
    POSE_LANDMARK_INDEX.RIGHT_ANKLE,
  );

  // Torso tilt relative to upright vertical (0° upright, 90° horizontal)
  const lShoulder = landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER];
  const rShoulder = landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER];
  const lHip = landmarks[POSE_LANDMARK_INDEX.LEFT_HIP];
  const rHip = landmarks[POSE_LANDMARK_INDEX.RIGHT_HIP];

  if (
    isVisible(lShoulder, visibilityThreshold) &&
    isVisible(rShoulder, visibilityThreshold) &&
    isVisible(lHip, visibilityThreshold) &&
    isVisible(rHip, visibilityThreshold)
  ) {
    const midShoulder: LandmarkPoint = {
      x: (lShoulder.x + rShoulder.x) / 2,
      y: (lShoulder.y + rShoulder.y) / 2,
    };
    const midHip: LandmarkPoint = {
      x: (lHip.x + rHip.x) / 2,
      y: (lHip.y + rHip.y) / 2,
    };
    const uprightRef: LandmarkPoint = {
      x: midHip.x,
      y: midHip.y - 1,
    };
    angles.torsoTilt = calculateAngle(midShoulder, midHip, uprightRef);
  }

  return angles;
}

function buildAlignmentCue(
  joint: JointAngleName,
  signedDiff: number,
  status: JointComparisonStatus,
): string {
  const label = JOINT_LABELS[joint].toLowerCase();
  const absDiff = Math.abs(signedDiff);

  if (status === "correct") {
    return `${JOINT_LABELS[joint]} is aligned`;
  }

  if (joint === "torsoTilt") {
    return signedDiff > 0
      ? `Lift your chest slightly (${absDiff}° more tilt than target)`
      : `Lean forward gently (${absDiff}° more upright than target)`;
  }

  if (joint.includes("Knee") || joint.includes("Elbow")) {
    return signedDiff > 0
      ? `Soften or bend your ${label} by ~${absDiff}°`
      : `Extend your ${label} by ~${absDiff}°`;
  }

  if (joint.includes("Shoulder")) {
    return signedDiff > 0
      ? `Lower your ${label} slightly (~${absDiff}°)`
      : `Raise your ${label} slightly (~${absDiff}°)`;
  }

  return signedDiff > 0
    ? `Deepen the fold at your ${label} (~${absDiff}°)`
    : `Open up your ${label} slightly (~${absDiff}°)`;
}

/**
 * Compares live detected joint angles against a pose keyframe's target angles.
 */
export function comparePoseAngles(
  current: PoseAngles,
  target: PoseAngles,
  toleranceDeg: number,
): PoseComparisonResult {
  const safeTolerance = Math.max(1, toleranceDeg);
  const warningLimit = safeTolerance * 1.75;
  const jointResults: Record<string, JointResult> = {};

  const targetEntries = Object.entries(target).filter(
    (entry): entry is [JointAngleName, number] => typeof entry[1] === "number",
  );

  if (targetEntries.length === 0) {
    return { overallMatch: false, score: 0, jointResults };
  }

  let scoreTotal = 0;
  let allCorrect = true;

  for (const [joint, targetDeg] of targetEntries) {
    const currentDeg = current[joint];

    if (typeof currentDeg !== "number") {
      allCorrect = false;
      scoreTotal += 40;
      jointResults[joint] = {
        status: "warning",
        diffDeg: 0,
        cue: `Adjust frame so your ${JOINT_LABELS[joint].toLowerCase()} is visible`,
      };
      continue;
    }

    const signedDiff = Math.round(currentDeg - targetDeg);
    const absDiff = Math.abs(signedDiff);

    let status: JointComparisonStatus;
    let jointScore: number;

    if (absDiff <= safeTolerance) {
      status = "correct";
      jointScore = 100;
    } else if (absDiff <= warningLimit) {
      status = "warning";
      const ratio = (absDiff - safeTolerance) / (warningLimit - safeTolerance);
      jointScore = Math.round(85 - ratio * 35);
      allCorrect = false;
    } else {
      status = "incorrect";
      const excess = Math.min(45, absDiff - warningLimit);
      jointScore = Math.max(0, Math.round(49 - (excess / 45) * 49));
      allCorrect = false;
    }

    scoreTotal += jointScore;
    jointResults[joint] = {
      status,
      diffDeg: absDiff,
      cue: buildAlignmentCue(joint, signedDiff, status),
    };
  }

  return {
    overallMatch: allCorrect,
    score: Math.round(scoreTotal / targetEntries.length),
    jointResults,
  };
}
