"use client";

import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { siteConfig } from "@/config/site";

export function PublicFooter() {
  const [isNativeApk, setIsNativeApk] = useState(false);

  useEffect(() => {
    setIsNativeApk(Capacitor.isNativePlatform());
  }, []);

  // Keep the Capacitor Android APK focused strictly on the Unity Voice Orb.
  if (isNativeApk) {
    return null;
  }

  return (
    <footer className="border-t border-border-soft bg-surface/60">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-slate-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <p>{siteConfig.name}</p>
        <p>Calm, responsive AI wellness platform for clients &amp; coaches.</p>
      </div>
    </footer>
  );
}
