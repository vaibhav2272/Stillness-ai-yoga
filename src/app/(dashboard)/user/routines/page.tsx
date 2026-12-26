"use client";

import * as React from "react";
import Link from "next/link";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { ArrowRight, Dumbbell, Loader2, Sparkles, Wind } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { BenefitsAccordion } from "@/components/shared/benefits-accordion";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/context/auth-context";
import { db } from "@/lib/firebase";
import { loadLocalRoutines, mapRoutineDoc } from "@/lib/firestore-routines";
import { SAMPLE_ROUTINES } from "@/lib/sample-routines";
import { cn } from "@/lib/utils";
import type { RoutineDoc, RoutineType } from "@/types/routine";

type FilterKey = "all" | RoutineType;

const FILTER_TABS: Array<{ id: FilterKey; label: string }> = [
  { id: "all", label: "All" },
  { id: "pose_hold", label: "Yoga Poses" },
  { id: "rep_exercise", label: "Exercises" },
  { id: "breathing", label: "Breathing" },
];

const TYPE_META: Record<
  RoutineType,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  pose_hold: { label: "Yoga Poses", icon: Sparkles },
  rep_exercise: { label: "Exercise", icon: Dumbbell },
  breathing: { label: "Breathing", icon: Wind },
};

function describeRoutineMeta(routine: RoutineDoc): string {
  if (routine.type === "pose_hold") {
    const totalSec = routine.poses.reduce((sum, pose) => sum + pose.holdSeconds, 0);
    return `${routine.poses.length} poses · ~${Math.max(1, Math.round(totalSec / 60))} min holds`;
  }
  if (routine.type === "rep_exercise" && routine.repConfig) {
    return `${routine.repConfig.targetReps} reps · ±${routine.repConfig.toleranceDeg}° tolerance`;
  }
  if (routine.type === "breathing" && routine.breathingConfig) {
    const b = routine.breathingConfig;
    const total = (b.inhaleSec + b.holdInSec + b.exhaleSec + b.holdOutSec) * b.cycles;
    return `${b.inhaleSec}-${b.holdInSec}-${b.exhaleSec}-${b.holdOutSec} · ${b.cycles} cycles · ${Math.floor(total / 60)}m ${total % 60}s`;
  }
  return "Guided session";
}

export default function UserRoutinesPage() {
  const { isFirebaseConfigured } = useAuth();
  const [routines, setRoutines] = React.useState<RoutineDoc[]>([]);
  const [usingSamples, setUsingSamples] = React.useState<boolean>(false);
  const [loading, setLoading] = React.useState<boolean>(true);
  const [filter, setFilter] = React.useState<FilterKey>("all");

  React.useEffect(() => {
    if (!isFirebaseConfigured || !db) {
      const localPublished = loadLocalRoutines().filter((item) => item.isPublished);
      if (localPublished.length > 0) {
        setRoutines(localPublished);
        setUsingSamples(false);
      } else {
        setRoutines(SAMPLE_ROUTINES);
        setUsingSamples(true);
      }
      setLoading(false);
      return;
    }

    const q = query(collection(db, "routines"), where("isPublished", "==", true));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((docSnap) =>
          mapRoutineDoc(docSnap.id, docSnap.data() as Record<string, unknown>),
        );
        if (items.length > 0) {
          setRoutines(items);
          setUsingSamples(false);
        } else {
          setRoutines(SAMPLE_ROUTINES);
          setUsingSamples(true);
        }
        setLoading(false);
      },
      () => {
        setRoutines(SAMPLE_ROUTINES);
        setUsingSamples(true);
        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, [isFirebaseConfigured]);

  const filtered =
    filter === "all"
      ? routines
      : routines.filter((routine) => routine.type === filter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Routines"
        description="Choose a published yoga flow, dynamic exercise, or guided breathing session to practice with real-time coaching."
        badge={
          usingSamples ? (
            <Badge tone="sage">Starter samples</Badge>
          ) : (
            <Badge tone="slate">{routines.length} published</Badge>
          )
        }
      />

      {/* Filter tabs */}
      <div className="flex flex-wrap gap-2">
        {FILTER_TABS.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={cn(
                "inline-flex h-10 cursor-pointer items-center rounded-xl px-4 text-sm font-medium transition-colors",
                active
                  ? "bg-sage-500 text-white shadow-xs"
                  : "border border-border-soft bg-surface text-slate-body hover:bg-surface-muted hover:text-slate-ink",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading routines…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-5 w-5" />}
          title="No routines in this category"
          description="Try selecting All or ask a coach to publish a routine in this category."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((routine) => {
            const meta = TYPE_META[routine.type];
            const Icon = meta.icon;

            return (
              <Card
                key={routine.id}
                className="flex flex-col justify-between transition-shadow hover:shadow-[var(--shadow-soft)]"
              >
                <CardHeader>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sage-50 text-sage-600">
                      <Icon className="h-5 w-5" />
                    </span>
                    <Badge tone="slate">{meta.label}</Badge>
                  </div>
                  <CardTitle>{routine.title}</CardTitle>
                  <CardDescription>{routine.description}</CardDescription>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="space-y-1 text-xs text-slate-muted">
                    <p className="font-medium text-slate-body">
                      {describeRoutineMeta(routine)}
                    </p>
                    <p>Guided by {routine.coachName}</p>
                  </div>

                  <BenefitsAccordion benefits={routine.benefits} />

                  <Link
                    href={`/user/practice?routineId=${routine.id}`}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-sage-500 px-4 text-sm font-medium text-white shadow-xs transition-colors hover:bg-sage-600"
                  >
                    Start Practice
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
