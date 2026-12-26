export type DifficultyLevel = "gentle" | "beginner" | "intermediate" | "advanced";

export type PracticeCategory =
  | "yoga"
  | "mobility"
  | "breathwork"
  | "strength"
  | "recovery";

export type RoutineType = "pose_hold" | "rep_exercise" | "breathing";

export type JointAngleName =
  | "leftElbow"
  | "rightElbow"
  | "leftShoulder"
  | "rightShoulder"
  | "leftHip"
  | "rightHip"
  | "leftKnee"
  | "rightKnee"
  | "torsoTilt";

export type PoseAngles = Partial<Record<JointAngleName, number>>;

export type JointComparisonStatus = "correct" | "warning" | "incorrect";

export interface JointResult {
  status: JointComparisonStatus;
  diffDeg: number;
  cue: string;
}

export interface PoseComparisonResult {
  overallMatch: boolean;
  score: number;
  jointResults: Record<string, JointResult>;
}

export interface PoseKeyframe {
  id: string;
  name: string;
  order: number;
  targetAngles: PoseAngles;
  toleranceDeg: number;
  holdSeconds: number;
  instruction: string;
}

export interface RepExerciseConfig {
  primaryJoint: JointAngleName;
  startAngle: number;
  peakAngle: number;
  targetReps: number;
  toleranceDeg: number;
  instruction: string;
}

export interface BreathingConfig {
  inhaleSec: number;
  holdInSec: number;
  exhaleSec: number;
  holdOutSec: number;
  cycles: number;
  handToNoseCheck: boolean;
  checkPosture: boolean;
  postureToleranceDeg: number;
  voiceCue: string;
}

export interface RoutineBenefit {
  text: string;
  source: string;
}

export interface RoutineDoc {
  id: string;
  title: string;
  description: string;
  type: RoutineType;
  coachId: string;
  coachName: string;
  isPublished: boolean;
  poses: PoseKeyframe[];
  repConfig?: RepExerciseConfig;
  breathingConfig?: BreathingConfig;
  benefits?: RoutineBenefit[];
  createdAt: string | null;
  updatedAt?: string | null;
}

export interface PoseStep {
  id: string;
  name: string;
  durationSeconds: number;
  cue?: string;
}

export interface RoutineSummary {
  id: string;
  title: string;
  category: PracticeCategory;
  difficulty: DifficultyLevel;
  durationMinutes: number;
  poseCount: number;
  coachId?: string;
}

export interface PracticeSessionRecord {
  id: string;
  routineId: string;
  userId: string;
  completedAt: string;
  durationMinutes: number;
}
