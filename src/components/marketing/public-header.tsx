"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { CalendarClock, Compass, Layers, LogIn } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { InstallAppButton } from "@/components/InstallAppButton";
import { useAuth } from "@/context/auth-context";
import { getHomeRouteForRole } from "@/lib/permissions";
import { cn } from "@/lib/utils";

export function PublicHeader() {
  const pathname = usePathname();
  const { user, profile, isFirebaseConfigured } = useAuth();
  const isSignedIn = isFirebaseConfigured && Boolean(user && profile);

  const isUnityActive = pathname === "/" || pathname.startsWith("/unity");
  const [isNativeApk, setIsNativeApk] = useState(false);

  useEffect(() => {
    setIsNativeApk(Capacitor.isNativePlatform());
  }, []);

  // Hide non-AI navigation chrome when running inside the AI-only Android APK.
  if (isNativeApk) {
    return null;
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border-soft/80 bg-canvas/90 backdrop-blur-md">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-3">
          <Logo href="/" />

          {/* Desktop quick links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1.5"
          >
            <Link
              href="/"
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-medium transition-colors",
                isUnityActive
                  ? "bg-sage-100 text-sage-800"
                  : "text-slate-body hover:bg-surface-muted hover:text-slate-ink",
              )}
            >
              <CalendarClock className="h-4 w-4 text-sage-600" />
              Unity
            </Link>
            <Link
              href="/user/routines"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-slate-body transition-colors hover:bg-surface-muted hover:text-slate-ink"
            >
              <Compass className="h-4 w-4 text-slate-muted" />
              Yoga &amp; Breathing
            </Link>
            <Link
              href="/coach/routines"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-slate-body transition-colors hover:bg-surface-muted hover:text-slate-ink"
            >
              <Layers className="h-4 w-4 text-slate-muted" />
              Coach Studio
            </Link>
          </nav>

          {/* Install & Auth actions */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <InstallAppButton />
            {isSignedIn && profile ? (
              <Link
                href={getHomeRouteForRole(profile.role)}
                className="inline-flex h-10 items-center rounded-xl bg-sage-500 px-4 text-sm font-medium text-white shadow-xs transition-colors hover:bg-sage-600"
              >
                Open Workspace
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  aria-label="Sign in"
                  title="Sign in"
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-2.5 text-sm font-medium text-slate-body transition-colors hover:bg-surface-muted hover:text-slate-ink sm:h-10 sm:px-3"
                >
                  <LogIn className="h-4 w-4 sm:hidden" />
                  <span className="hidden sm:inline">Sign in</span>
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-9 items-center rounded-xl bg-sage-500 px-3 text-xs font-medium text-white shadow-xs transition-colors hover:bg-sage-600 sm:h-10 sm:px-4 sm:text-sm whitespace-nowrap"
                >
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Mobile quick links row */}
        <nav
          aria-label="Mobile quick links"
          className="flex md:hidden items-center gap-1.5 overflow-x-auto pb-2.5 -mx-1 px-1"
        >
          <Link
            href="/"
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium whitespace-nowrap transition-colors",
              isUnityActive
                ? "bg-sage-100 text-sage-800"
                : "border border-border-soft bg-surface text-slate-body",
            )}
          >
            <CalendarClock className="h-3.5 w-3.5 text-sage-600" />
            Unity
          </Link>
          <Link
            href="/user/routines"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border-soft bg-surface px-3 text-xs font-medium text-slate-body whitespace-nowrap"
          >
            <Compass className="h-3.5 w-3.5 text-slate-muted" />
            Yoga &amp; Breathing
          </Link>
          <Link
            href="/coach/routines"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border-soft bg-surface px-3 text-xs font-medium text-slate-body whitespace-nowrap"
          >
            <Layers className="h-3.5 w-3.5 text-slate-muted" />
            Coach Studio
          </Link>
        </nav>
      </div>
    </header>
  );
}
