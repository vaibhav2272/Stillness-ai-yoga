import type { BlockCategory, PlannedTask, TrackId } from "@/types/unity";

export const CATEGORY_STYLE: Record<
  BlockCategory,
  {
    card: string;
    cardDone: string;
    accentBar: string;
    badge: string;
    dot: string;
    label: string;
    checkActive: string;
  }
> = {
  sleep: {
    card: "bg-indigo-500/[0.08] border-indigo-400/20 hover:border-indigo-400/35",
    cardDone: "bg-indigo-500/[0.05] border-indigo-400/15",
    accentBar: "bg-indigo-400/80",
    badge: "bg-indigo-500/15 text-indigo-200 border-indigo-400/25",
    dot: "bg-indigo-400",
    label: "Sleep Lock",
    checkActive: "bg-indigo-400/90 border-indigo-300 text-slate-950",
  },
  meditation: {
    card: "bg-teal-500/[0.08] border-teal-400/20 hover:border-amber-300/30",
    cardDone: "bg-teal-500/[0.05] border-teal-400/15",
    accentBar: "bg-gradient-to-b from-teal-400/90 to-amber-300/75",
    badge: "bg-teal-500/15 text-teal-200 border-teal-400/25",
    dot: "bg-teal-400",
    label: "Stillness",
    checkActive: "bg-teal-400/90 border-teal-200 text-slate-950",
  },
  syllabus: {
    card: "bg-emerald-500/[0.07] border-emerald-400/20 hover:border-emerald-400/35",
    cardDone: "bg-emerald-500/[0.04] border-emerald-400/15",
    accentBar: "bg-emerald-400/85",
    badge: "bg-emerald-500/15 text-emerald-200 border-emerald-400/25",
    dot: "bg-emerald-400",
    label: "Library & Study",
    checkActive: "bg-emerald-400/90 border-emerald-200 text-slate-950",
  },
  reading: {
    card: "bg-rose-500/[0.07] border-rose-400/20 hover:border-rose-400/35",
    cardDone: "bg-rose-500/[0.04] border-rose-400/15",
    accentBar: "bg-rose-400/80",
    badge: "bg-rose-500/15 text-rose-200 border-rose-400/25",
    dot: "bg-rose-400",
    label: "Reading",
    checkActive: "bg-rose-400/90 border-rose-200 text-slate-950",
  },
  routine: {
    card: "bg-slate-800/45 border-slate-700/50 hover:border-slate-600/70",
    cardDone: "bg-slate-800/25 border-slate-700/35",
    accentBar: "bg-slate-400/60",
    badge: "bg-slate-700/45 text-slate-300 border-slate-600/50",
    dot: "bg-slate-400",
    label: "Anchor",
    checkActive: "bg-slate-300 border-slate-200 text-slate-950",
  },
  checkin: {
    card: "bg-amber-500/[0.06] border-amber-400/20 hover:border-indigo-300/35",
    cardDone: "bg-amber-500/[0.04] border-amber-400/15",
    accentBar: "bg-gradient-to-b from-amber-300/80 to-indigo-400/80",
    badge: "bg-amber-500/15 text-amber-200 border-amber-400/25",
    dot: "bg-amber-300",
    label: "Reflection",
    checkActive: "bg-amber-300 border-amber-200 text-slate-950",
  },
};

export const TRACK_BADGE_STYLE: Record<PlannedTask["track"], { label: string; className: string }> = {
  cse: {
    label: "CSE · 9+ CGPA",
    className: "bg-emerald-500/15 text-emerald-200 border-emerald-400/25",
  },
  philosophy: {
    label: "Philosophy XH-C4",
    className: "bg-teal-500/15 text-teal-200 border-teal-400/25",
  },
  gov: {
    label: "SSC / RRB",
    className: "bg-amber-500/15 text-amber-200 border-amber-400/25",
  },
  reading: {
    label: "Book Reading",
    className: "bg-rose-500/15 text-rose-200 border-rose-400/25",
  },
  review: {
    label: "Review",
    className: "bg-slate-700/50 text-slate-200 border-slate-600/50",
  },
  buffer: {
    label: "Stillness Pause",
    className: "bg-indigo-500/15 text-indigo-200 border-indigo-400/25",
  },
};

export const TRACK_COLOR_BAR: Record<TrackId, string> = {
  cse: "bg-emerald-400/85",
  philosophy: "bg-teal-400/85",
  gov: "bg-amber-300/85",
};
