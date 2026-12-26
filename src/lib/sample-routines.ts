import type { RoutineDoc } from "@/types/routine";

/**
 * Built-in starter routines displayed automatically on /user/routines when no
 * published Firestore or local preview routines exist yet.
 */
export const SAMPLE_ROUTINES: RoutineDoc[] = [
  {
    id: "sample-surya-mini",
    title: "3-Pose Mini Surya Namaskar",
    description:
      "A gentle three-pose sun salutation flow to wake up your spine, shoulders, and hamstrings.",
    type: "pose_hold",
    coachId: "sample-coach",
    coachName: "Stillness AI Starter",
    isPublished: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    benefits: [
      {
        text: "Supports gentle spine mobility, full-body flexibility, and healthy blood circulation.",
        source: "Ministry of AYUSH Common Yoga Protocol",
      },
      {
        text: "Traditionally practiced to warm the body and harmonize breath with steady posture transitions.",
        source: "Hatha Yoga Pradipika",
      },
    ],
    poses: [
      {
        id: "surya-mountain",
        name: "Mountain Pose (Tadasana)",
        order: 1,
        targetAngles: {
          leftElbow: 170,
          rightElbow: 170,
          leftShoulder: 18,
          rightShoulder: 18,
          torsoTilt: 5,
        },
        toleranceDeg: 20,
        holdSeconds: 4,
        instruction: "Stand tall, soften your shoulders down, and let your palms rest gently by your sides.",
      },
      {
        id: "surya-upward-salute",
        name: "Upward Salute (Urdhva Hastasana)",
        order: 2,
        targetAngles: {
          leftElbow: 168,
          rightElbow: 168,
          leftShoulder: 160,
          rightShoulder: 160,
          torsoTilt: 6,
        },
        toleranceDeg: 22,
        holdSeconds: 4,
        instruction: "Inhale deeply and sweep both arms overhead while keeping your chest lifted.",
      },
      {
        id: "surya-forward-fold",
        name: "Forward Fold (Uttanasana)",
        order: 3,
        targetAngles: {
          leftHip: 75,
          rightHip: 75,
          torsoTilt: 85,
        },
        toleranceDeg: 25,
        holdSeconds: 4,
        instruction: "Exhale and hinge softly at your hips, letting your head and arms release toward the mat.",
      },
    ],
  },
  {
    id: "sample-squat-10",
    title: "Bodyweight Squat Challenge",
    description:
      "Controlled lower-body strength set with automatic rep counting via your left knee angle.",
    type: "rep_exercise",
    coachId: "sample-coach",
    coachName: "Stillness AI Starter",
    isPublished: true,
    createdAt: "2026-01-02T00:00:00.000Z",
    benefits: [
      {
        text: "Builds functional lower-body muscular strength and supports knee and hip joint stability.",
        source: "WHO Physical Activity Guidelines",
      },
      {
        text: "Regular multi-joint resistance movement contributes to metabolic health and everyday balance.",
        source: "ACSM (American College of Sports Medicine)",
      },
    ],
    poses: [],
    repConfig: {
      primaryJoint: "leftKnee",
      startAngle: 170,
      peakAngle: 95,
      targetReps: 10,
      toleranceDeg: 18,
      instruction: "Lower hips smoothly with chest proud, then exhale as you press back up to standing.",
    },
  },
  {
    id: "sample-box-breathing",
    title: "Calm Box Breathing 4-4-4-4",
    description:
      "Steady four-part pranayama rhythm with gentle upright posture awareness to settle the nervous system.",
    type: "breathing",
    coachId: "sample-coach",
    coachName: "Stillness AI Starter",
    isPublished: true,
    createdAt: "2026-01-03T00:00:00.000Z",
    benefits: [
      {
        text: "Promotes a steady breath rhythm, calm nervous system response, and focused relaxation.",
        source: "Ministry of AYUSH",
      },
      {
        text: "Paced diaphragmatic breathing helps support comfortable breathing efficiency and calm awareness.",
        source: "American Lung Association",
      },
    ],
    poses: [],
    breathingConfig: {
      inhaleSec: 4,
      holdInSec: 4,
      exhaleSec: 4,
      holdOutSec: 4,
      cycles: 5,
      handToNoseCheck: false,
      checkPosture: true,
      postureToleranceDeg: 15,
      voiceCue: "Breathe smoothly and keep your jaw and shoulders relaxed.",
    },
  },
];

export function findSampleRoutine(id: string): RoutineDoc | undefined {
  return SAMPLE_ROUTINES.find((item) => item.id === id);
}
