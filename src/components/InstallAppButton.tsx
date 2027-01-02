"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  CheckCircle2,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from "lucide-react";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

const BANNER_DISMISSED_KEY = "stillness_pwa_banner_dismissed_v1";

interface PwaInstallContextValue {
  hydrated: boolean;
  isStandalone: boolean;
  isIos: boolean;
  canPromptNative: boolean;
  bannerDismissed: boolean;
  dismissBanner: () => void;
  triggerInstall: () => Promise<void>;
}

const PwaInstallContext = createContext<PwaInstallContextValue>({
  hydrated: false,
  isStandalone: false,
  isIos: false,
  canPromptNative: false,
  bannerDismissed: true,
  dismissBanner: () => undefined,
  triggerInstall: async () => undefined,
});

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    nav.standalone === true ||
    document.referrer.startsWith("android-app://")
  );
}

function detectIos(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const isAppleMobile = /iPhone|iPad|iPod/i.test(ua);
  const isIpadOs =
    window.navigator.platform === "MacIntel" &&
    window.navigator.maxTouchPoints > 1;
  return isAppleMobile || isIpadOs;
}

export function PwaInstallProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [hydrated, setHydrated] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(true);
  const [apkAvailable, setApkAvailable] = useState(false);

  const apkUrl = siteConfig.androidApkUrl;
  const isExternalApk = /^https?:\/\//i.test(apkUrl);

  useEffect(() => {
    setHydrated(true);
    setIsStandalone(detectStandalone());
    setIsIos(detectIos());

    try {
      setBannerDismissed(
        window.localStorage.getItem(BANNER_DISMISSED_KEY) === "1",
      );
    } catch {
      setBannerDismissed(false);
    }

    // Register minimal service worker for installability.
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch(() => {
          // Non-fatal: app still works without SW.
        });
    }

    const mq = window.matchMedia("(display-mode: standalone)");
    const handleDisplayChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setIsStandalone(true);
        setModalOpen(false);
      }
    };
    if (mq.addEventListener) {
      mq.addEventListener("change", handleDisplayChange);
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setJustInstalled(true);
      setModalOpen(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      if (mq.removeEventListener) {
        mq.removeEventListener("change", handleDisplayChange);
      }
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt,
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  // Probe optional local APK only when modal opens (external URLs are assumed valid).
  useEffect(() => {
    if (!modalOpen) return;
    if (isExternalApk) {
      setApkAvailable(true);
      return;
    }
    let cancelled = false;
    fetch(apkUrl, { method: "HEAD" })
      .then((res) => {
        if (cancelled) return;
        const contentType = res.headers.get("content-type") || "";
        setApkAvailable(res.ok && !contentType.includes("text/html"));
      })
      .catch(() => {
        if (!cancelled) setApkAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, [modalOpen, apkUrl, isExternalApk]);

  // Close modal with Escape key.
  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
    try {
      window.localStorage.setItem(BANNER_DISMISSED_KEY, "1");
    } catch {
      // Ignore storage errors.
    }
  }, []);

  const triggerInstall = useCallback(async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") {
          setJustInstalled(true);
        }
      } catch {
        setModalOpen(true);
      } finally {
        setDeferredPrompt(null);
      }
      return;
    }
    setModalOpen(true);
  }, [deferredPrompt]);

  return (
    <PwaInstallContext.Provider
      value={{
        hydrated,
        isStandalone,
        isIos,
        canPromptNative: Boolean(deferredPrompt),
        bannerDismissed,
        dismissBanner,
        triggerInstall,
      }}
    >
      {children}

      {modalOpen && !isStandalone && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-ink/40 p-4 backdrop-blur-xs sm:items-center"
          onClick={() => setModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-app-modal-title"
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-border-soft bg-surface p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sage-100 text-sage-700">
                  <Smartphone className="h-5 w-5" />
                </span>
                <div>
                  <h2
                    id="install-app-modal-title"
                    className="text-base font-semibold text-slate-ink"
                  >
                    Install Unity App
                  </h2>
                  <p className="text-xs text-slate-muted">
                    Unity — Stillness AI Yoga
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close install dialog"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-muted transition-colors hover:bg-surface-muted hover:text-slate-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {justInstalled ? (
              <div className="mt-5 flex items-center gap-2.5 rounded-2xl border border-sage-200 bg-sage-50 p-4 text-sm text-sage-800">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-sage-600" />
                <span>Installed! Open Unity from your home screen.</span>
              </div>
            ) : isIos ? (
              <div className="mt-5 space-y-3">
                <p className="text-sm text-slate-body">
                  Add Unity to your iPhone or iPad home screen for instant,
                  full-screen access:
                </p>
                <ol className="space-y-2.5 rounded-2xl border border-border-soft bg-canvas p-4 text-sm text-slate-ink">
                  <li className="flex items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sage-100 text-sage-700">
                      <Share className="h-4 w-4" />
                    </span>
                    <span>
                      Tap <strong className="font-semibold">Share</strong> in
                      Safari&apos;s toolbar
                    </span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sage-100 text-sage-700">
                      <PlusSquare className="h-4 w-4" />
                    </span>
                    <span>
                      Scroll down and tap{" "}
                      <strong className="font-semibold">
                        Add to Home Screen
                      </strong>
                    </span>
                  </li>
                </ol>
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                <p className="text-sm text-slate-body">
                  Install Unity directly to your phone or computer in two quick
                  taps:
                </p>
                <ol className="space-y-2.5 rounded-2xl border border-border-soft bg-canvas p-4 text-sm text-slate-ink">
                  <li className="flex items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sage-100 text-sage-700">
                      <MoreVertical className="h-4 w-4" />
                    </span>
                    <span>
                      Open your browser menu ({"⋮"} or address-bar install icon)
                    </span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sage-100 text-sage-700">
                      <Download className="h-4 w-4" />
                    </span>
                    <span>
                      Choose{" "}
                      <strong className="font-semibold">Install app</strong> or{" "}
                      <strong className="font-semibold">
                        Add to Home screen
                      </strong>
                    </span>
                  </li>
                </ol>
              </div>
            )}

            {/* Optional Direct Android APK fallback slot */}
            {apkAvailable && (
              <div className="mt-4 border-t border-border-soft pt-4">
                <a
                  href={apkUrl}
                  download={isExternalApk ? undefined : "unity.apk"}
                  target={isExternalApk ? "_blank" : undefined}
                  rel={isExternalApk ? "noopener noreferrer" : undefined}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-sage-200 bg-sage-50 px-4 text-sm font-medium text-sage-800 transition-colors hover:bg-sage-100"
                >
                  <Download className="h-4 w-4 text-sage-600" />
                  <span>Download Android APK</span>
                </a>
              </div>
            )}

            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="mt-4 inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-xl bg-sage-500 px-4 text-sm font-medium text-white transition-colors hover:bg-sage-600"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </PwaInstallContext.Provider>
  );
}

export interface InstallAppButtonProps {
  className?: string;
  label?: string;
}

export function InstallAppButton({
  className,
  label = "Install App",
}: InstallAppButtonProps) {
  const { hydrated, isStandalone, triggerInstall } =
    useContext(PwaInstallContext);

  // Hide automatically when running inside the installed standalone app.
  if (!hydrated || isStandalone) return null;

  return (
    <button
      type="button"
      onClick={() => void triggerInstall()}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sage-200 bg-sage-50 px-2.5 text-sm font-medium text-sage-800 transition-colors hover:bg-sage-100 sm:px-3 whitespace-nowrap",
        className,
      )}
    >
      <Download className="h-4 w-4 text-sage-600" />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

export function MobileInstallBanner() {
  const { hydrated, isStandalone, bannerDismissed, dismissBanner, triggerInstall } =
    useContext(PwaInstallContext);

  // Subtle mobile-only prompt; auto-hides when installed or dismissed.
  if (!hydrated || isStandalone || bannerDismissed) return null;

  return (
    <div className="border-b border-sage-200/80 bg-sage-50/95 px-3 py-2 md:hidden">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sage-500 text-white shadow-xs">
            <Smartphone className="h-4 w-4" />
          </span>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-xs font-semibold text-slate-ink">
              Install Unity App
            </p>
            <p className="truncate text-[11px] text-slate-muted">
              Quick home-screen access
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void triggerInstall()}
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-sage-500 px-3 text-xs font-medium text-white transition-colors hover:bg-sage-600"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Install</span>
          </button>
          <button
            type="button"
            onClick={dismissBanner}
            aria-label="Dismiss install banner"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-muted transition-colors hover:bg-sage-100 hover:text-slate-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
