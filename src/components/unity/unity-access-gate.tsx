"use client";

import React, { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Eye, EyeOff, Lock, Sparkles } from "lucide-react";

export const UNITY_UNLOCK_KEY = "stillness_unity_unlocked_v1";
const UNITY_ACCESS_EVENT = "unity-access-change";
const SECRET_CODE = "unity";

export function lockUnityAccess(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(UNITY_UNLOCK_KEY);
    window.dispatchEvent(new Event(UNITY_ACCESS_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function UnityAccessGate({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [code, setCode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Bypass the secret-code screen automatically inside the Capacitor Android APK.
    if (Capacitor.isNativePlatform()) {
      setUnlocked(true);
      setHydrated(true);
      return;
    }

    const syncUnlocked = () => {
      try {
        setUnlocked(window.localStorage.getItem(UNITY_UNLOCK_KEY) === "true");
      } catch {
        setUnlocked(false);
      }
    };

    syncUnlocked();
    setHydrated(true);

    window.addEventListener(UNITY_ACCESS_EVENT, syncUnlocked);
    window.addEventListener("storage", syncUnlocked);
    return () => {
      window.removeEventListener(UNITY_ACCESS_EVENT, syncUnlocked);
      window.removeEventListener("storage", syncUnlocked);
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim().toLowerCase() === SECRET_CODE) {
      setError(null);
      setCode("");
      try {
        window.localStorage.setItem(UNITY_UNLOCK_KEY, "true");
      } catch {
        // Still allow session unlock even if storage is unavailable
      }
      setUnlocked(true);
      window.dispatchEvent(new Event(UNITY_ACCESS_EVENT));
      return;
    }

    setError("That code didn't match. Please try again.");
  };

  if (!hydrated) {
    return (
      <div className="flex min-h-[420px] items-center justify-center rounded-3xl border border-slate-800/80 bg-[#0c1220] p-8 text-slate-400">
        <div className="h-8 w-8 animate-pulse rounded-full border border-teal-400/30 bg-teal-500/10" />
      </div>
    );
  }

  if (unlocked) {
    return <>{children}</>;
  }

  return (
    <div className="relative flex min-h-[460px] items-center justify-center overflow-hidden rounded-3xl border border-slate-800/80 bg-[#0c1220] px-5 py-14 text-slate-100 shadow-xl sm:px-8">
      {/* Calm ambient glow */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-1/2 top-1/3 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-500/12 blur-3xl" />
        <div className="absolute bottom-0 left-1/2 h-48 w-96 -translate-x-1/2 rounded-full bg-indigo-500/12 blur-3xl" />
      </div>

      <div className="relative w-full max-w-md space-y-6 rounded-3xl border border-slate-800/90 bg-slate-900/80 p-6 shadow-2xl backdrop-blur-xl sm:p-8">
        <div className="flex flex-col items-center space-y-3 text-center">
          <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-teal-400/30 bg-gradient-to-br from-indigo-500/20 via-teal-500/20 to-amber-400/10">
            <Sparkles className="h-6 w-6 text-teal-200" />
            <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-slate-700 bg-slate-950 text-indigo-300">
              <Lock className="h-3 w-3" />
            </span>
          </div>

          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-slate-50">
              Enter Secret Code
            </h1>
            <p className="text-xs leading-relaxed text-slate-400">
              Unity is ready with no login required. Enter your secret code to open
              your daily routine, syllabus, and AI briefing.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <input
              type={showCode ? "text" : "password"}
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Secret code"
              autoFocus
              autoComplete="off"
              aria-label="Unity secret code"
              className="h-12 w-full rounded-xl border border-slate-700/90 bg-slate-950/70 pl-4 pr-11 text-sm text-slate-100 placeholder:text-slate-500 focus:border-teal-400/60 focus:outline-none focus:ring-2 focus:ring-teal-400/20"
            />
            <button
              type="button"
              onClick={() => setShowCode((v) => !v)}
              aria-label={showCode ? "Hide secret code" : "Show secret code"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:text-slate-200"
            >
              {showCode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3.5 py-2 text-center text-xs text-rose-200"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={!code.trim()}
            className="h-11 w-full cursor-pointer rounded-xl border border-teal-300/40 bg-teal-400/20 text-sm font-semibold text-teal-50 transition hover:bg-teal-400/30 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Unlock Unity
          </button>
        </form>

        <p className="text-center text-[11px] text-slate-500">
          Your unlock status stays remembered in this browser. Lock it anytime in{" "}
          <span className="text-slate-400">Unity → Settings</span>.
        </p>
      </div>
    </div>
  );
}
