"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpenCheck,
  CalendarClock,
  Cloud,
  CloudOff,
  LineChart,
  Loader2,
  Lock,
  Mic,
  MicOff,
  MoonStar,
  Settings,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { useStillness } from "@/context/unity-context";
import { UnityPopup } from "@/components/unity/unity-popup";
import { FocusShieldOverlay } from "@/components/unity/focus-shield-overlay";

const UNITY_NAV_ITEMS = [
  { href: "/user/unity", label: "Today", icon: CalendarClock },
  { href: "/user/unity/check-in", label: "Night Check-In", icon: MoonStar },
  { href: "/user/unity/syllabus", label: "Syllabus", icon: BookOpenCheck },
  { href: "/user/unity/insights", label: "Insights", icon: LineChart },
  { href: "/user/unity/settings", label: "Settings", icon: Settings },
];

export function UnityShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    state,
    hydrated,
    cloudSyncState,
    queuedTopics,
    speechSupported,
    wakeWordStatus,
    toggleUnityWakeWord,
    openUnity,
    openFocusShield,
  } = useStillness();

  return (
    <div className="overflow-hidden rounded-3xl border border-slate-800/80 bg-[#0c1220] text-slate-100 shadow-xl">
      {/* Unity Top Sub-Navigation */}
      <div className="border-b border-slate-800/80 bg-[#0c1220]/95 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-teal-400/30 bg-gradient-to-br from-indigo-500/20 via-teal-500/20 to-amber-400/10">
              <Sparkles className="h-4 w-4 text-teal-200" />
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#0c1220] ${
                  hydrated && wakeWordStatus === "listening"
                    ? "bg-teal-300 animate-pulse"
                    : "bg-indigo-400"
                }`}
              />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold tracking-tight text-slate-50">
                  Unity Planner
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium text-indigo-200">
                  <Lock className="h-2.5 w-2.5" />
                  8h {hydrated ? state.settings.bedtime : ""}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                {cloudSyncState === "synced" ? (
                  <span className="inline-flex items-center gap-1 text-emerald-300/90">
                    <Cloud className="h-3 w-3" />
                    Synced to account
                  </span>
                ) : cloudSyncState === "syncing" ? (
                  <span className="inline-flex items-center gap-1 text-teal-300/90">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Syncing…
                  </span>
                ) : cloudSyncState === "offline" ? (
                  <span className="inline-flex items-center gap-1 text-amber-200/90">
                    <CloudOff className="h-3 w-3" />
                    Saved offline
                  </span>
                ) : (
                  <span>Offline browser copy</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {hydrated && speechSupported && (
              <button
                type="button"
                onClick={toggleUnityWakeWord}
                title={
                  wakeWordStatus === "listening"
                    ? 'Listening for "Unity" — click to pause'
                    : 'Enable wake word: "Unity"'
                }
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-medium transition ${
                  wakeWordStatus === "listening"
                    ? "border-teal-300/45 bg-teal-500/20 text-teal-100"
                    : wakeWordStatus === "error"
                      ? "border-rose-400/35 bg-rose-500/15 text-rose-200"
                      : "border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-teal-400/40"
                }`}
              >
                {wakeWordStatus === "listening" ? (
                  <Mic className="h-3.5 w-3.5 text-teal-300 animate-pulse" />
                ) : (
                  <MicOff className="h-3.5 w-3.5 text-slate-400" />
                )}
                <span className="hidden sm:inline">
                  {wakeWordStatus === "listening" ? 'Listening' : 'Wake "Unity"'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openUnity()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-teal-400/30 bg-teal-500/15 px-3 py-1.5 text-[11px] font-semibold text-teal-100 transition hover:bg-teal-500/25"
            >
              <Sparkles className="h-3.5 w-3.5 text-teal-300" />
              <span>Ask Unity</span>
            </button>

            <button
              type="button"
              onClick={openFocusShield}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-rose-400/25 bg-rose-500/10 px-3 py-1.5 text-[11px] font-medium text-rose-200 transition hover:bg-rose-500/20"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-rose-300" />
              <span>Pause</span>
            </button>
          </div>
        </div>

        {/* Unity Sub-Route Tabs */}
        <nav
          aria-label="Unity planner sections"
          className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5"
        >
          {UNITY_NAV_ITEMS.map((item) => {
            const isActive =
              item.href === "/user/unity"
                ? pathname === "/user/unity"
                : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  isActive
                    ? "border-slate-700 bg-slate-800 text-slate-50 shadow-sm"
                    : "border-transparent text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${
                    isActive ? "text-teal-300" : "text-slate-400"
                  }`}
                />
                <span>{item.label}</span>
                {item.href === "/user/unity/syllabus" &&
                  queuedTopics.length > 0 &&
                  hydrated && (
                    <span className="rounded-full bg-emerald-500/20 px-1.5 text-[10px] font-semibold text-emerald-200">
                      {queuedTopics.length}
                    </span>
                  )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Main Unity Content */}
      <div className="p-4 sm:p-6">{children}</div>

      <div className="flex flex-col items-center justify-between gap-2 border-t border-slate-800/70 px-4 py-3.5 text-[11px] text-slate-500 sm:flex-row sm:px-6">
        <span>Unity · Stillness-First Daily Planner · Offline-first with Firebase sync</span>
        <span className="inline-flex items-center gap-1.5 text-slate-400/80">
          <Lock className="h-3 w-3 text-indigo-300/75" />
          8-hour sleep lock enforced across every plan &amp; reschedule
        </span>
      </div>

      {hydrated && (
        <>
          <UnityPopup />
          <FocusShieldOverlay />
        </>
      )}
    </div>
  );
}
