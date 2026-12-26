"use client";

import * as React from "react";
import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: "light" | "dark" | "auto";
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        },
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

const TURNSTILE_SCRIPT_ID = "cf-turnstile-script";

export interface SpamCheckProps {
  /** Called with `{ verified: true, token }` once verified, or `{ verified: false, token: null }` if reset/expired. */
  onVerifyChange: (state: { verified: boolean; token: string | null }) => void;
  /** Increment to force the Turnstile widget or dev checkbox to reset. */
  resetSignal?: number;
  className?: string;
}

/**
 * Spam protection component.
 * - Uses Cloudflare Turnstile when NEXT_PUBLIC_TURNSTILE_SITE_KEY is configured.
 * - Falls back to a dev-only checkbox when the key is omitted locally.
 */
export function SpamCheck({
  onVerifyChange,
  resetSignal = 0,
  className,
}: SpamCheckProps) {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || "";
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const widgetIdRef = React.useRef<string | null>(null);
  const [devChecked, setDevChecked] = React.useState(false);
  const [turnstileError, setTurnstileError] = React.useState<string | null>(null);

  // Reset dev checkbox or Turnstile widget when requested by parent form
  React.useEffect(() => {
    if (resetSignal === 0) return;
    setDevChecked(false);
    setTurnstileError(null);
    onVerifyChange({ verified: false, token: null });
    if (siteKey && widgetIdRef.current && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current);
    }
  }, [resetSignal, siteKey, onVerifyChange]);

  // Mount Cloudflare Turnstile when siteKey is provided
  React.useEffect(() => {
    if (!siteKey) return;

    let cancelled = false;

    const renderWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      if (widgetIdRef.current) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }

      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: "light",
        callback: (token: string) => {
          setTurnstileError(null);
          onVerifyChange({ verified: true, token });
        },
        "expired-callback": () => {
          onVerifyChange({ verified: false, token: null });
        },
        "error-callback": () => {
          setTurnstileError("Verification widget failed to load. Please refresh and retry.");
          onVerifyChange({ verified: false, token: null });
        },
      });
    };

    const existingScript = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
    if (window.turnstile) {
      renderWidget();
    } else if (existingScript) {
      existingScript.addEventListener("load", renderWidget, { once: true });
    } else {
      const script = document.createElement("script");
      script.id = TURNSTILE_SCRIPT_ID;
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.addEventListener("load", renderWidget, { once: true });
      script.addEventListener(
        "error",
        () => {
          setTurnstileError("Could not load Cloudflare Turnstile.");
          onVerifyChange({ verified: false, token: null });
        },
        { once: true },
      );
      document.head.appendChild(script);
    }

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, onVerifyChange]);

  if (siteKey) {
    return (
      <div className={cn("space-y-2", className)}>
        <div ref={containerRef} className="min-h-[65px]" />
        {turnstileError && (
          <p className="text-xs text-status-rejected-fg">{turnstileError}</p>
        )}
      </div>
    );
  }

  return (
    <label
      className={cn(
        "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors",
        devChecked
          ? "border-sage-300 bg-sage-50"
          : "border-border-soft bg-canvas hover:bg-surface-muted/70",
        className,
      )}
    >
      <input
        type="checkbox"
        checked={devChecked}
        onChange={(event) => {
          const checked = event.target.checked;
          setDevChecked(checked);
          onVerifyChange({
            verified: checked,
            token: checked ? "dev-spam-check-token" : null,
          });
        }}
        className="h-4.5 w-4.5 rounded border-border-soft accent-[#5f7d6c]"
      />
      <span className="flex flex-1 items-center gap-2 text-sm text-slate-ink">
        <ShieldCheck className="h-4 w-4 shrink-0 text-sage-600" />
        <span>I am human (Dev Spam Check)</span>
      </span>
      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-slate-muted uppercase">
        Dev
      </span>
    </label>
  );
}
