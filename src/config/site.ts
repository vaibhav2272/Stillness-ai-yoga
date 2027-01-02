import type { Role } from "@/types/auth";

export const siteConfig = {
  name: "Stillness AI",
  tagline: "Calm, AI-guided yoga and mindful movement for clients and coaches.",
  description:
    "Responsive AI yoga and exercise platform supporting clients, approved coaches, and admin governance.",
  /**
   * Optional direct Android APK download URL.
   * Drop your built APK into public/downloads/unity.apk or set
   * NEXT_PUBLIC_ANDROID_APK_URL (e.g. a GitHub Releases .apk URL).
   */
  androidApkUrl: process.env.NEXT_PUBLIC_ANDROID_APK_URL || "/downloads/unity.apk",
} as const;

export const ROLE_LABELS: Record<Role, string> = {
  user: "Client",
  pending_coach: "Pending Coach",
  coach: "Coach",
  rejected_coach: "Application Declined",
  admin: "Admin",
};

export const ROLE_HOME_ROUTES: Record<Role, string> = {
  user: "/user",
  pending_coach: "/pending-approval",
  coach: "/coach",
  rejected_coach: "/pending-approval",
  admin: "/admin",
};

export const PREVIEW_ROLE_COOKIE = "yoga_ai_preview_role";
