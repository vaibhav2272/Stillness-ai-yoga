import type { Role } from "@/types/auth";
import type { CoachFeatureKey } from "@/types/features";

export type NavIconName =
  | "home"
  | "sparkles"
  | "compass"
  | "calendarClock"
  | "activity"
  | "user"
  | "users"
  | "layers"
  | "settings"
  | "shield"
  | "userCheck"
  | "sliders";

export interface NavItem {
  label: string;
  href: string;
  icon: NavIconName;
  /** Shows up in the compact mobile bottom tab bar when true. */
  mobilePrimary?: boolean;
  /** Optional coach feature key that unlocks this navigation item. */
  requiredFeature?: CoachFeatureKey;
}

export const ROLE_NAVIGATION: Record<"user" | "coach" | "admin", NavItem[]> = {
  user: [
    { label: "Home", href: "/user", icon: "home", mobilePrimary: true },
    { label: "Routines", href: "/user/routines", icon: "compass", mobilePrimary: true },
    { label: "Practice", href: "/user/practice", icon: "sparkles", mobilePrimary: true },
    { label: "Unity", href: "/user/unity", icon: "calendarClock", mobilePrimary: true },
    { label: "Progress", href: "/user/progress", icon: "activity", mobilePrimary: true },
    { label: "Profile", href: "/user/profile", icon: "user", mobilePrimary: false },
  ],
  coach: [
    { label: "Overview", href: "/coach", icon: "home", mobilePrimary: true },
    {
      label: "Clients",
      href: "/coach/clients",
      icon: "users",
      mobilePrimary: true,
      requiredFeature: "canViewClients",
    },
    {
      label: "Routines",
      href: "/coach/routines",
      icon: "layers",
      mobilePrimary: true,
      requiredFeature: "canCreateRoutines",
    },
    {
      label: "AI Studio",
      href: "/coach/ai-studio",
      icon: "sparkles",
      mobilePrimary: true,
      requiredFeature: "canUploadVideos",
    },
    { label: "Settings", href: "/coach/settings", icon: "settings", mobilePrimary: false },
    { label: "Unity", href: "/user/unity", icon: "calendarClock", mobilePrimary: false },
  ],
  admin: [
    { label: "Overview", href: "/admin", icon: "shield", mobilePrimary: true },
    { label: "Approvals", href: "/admin/coaches", icon: "userCheck", mobilePrimary: true },
    { label: "Features", href: "/admin/features", icon: "sliders", mobilePrimary: true },
    { label: "Users", href: "/admin/users", icon: "users", mobilePrimary: true },
    { label: "Unity", href: "/user/unity", icon: "calendarClock", mobilePrimary: false },
    { label: "Settings", href: "/admin/settings", icon: "settings", mobilePrimary: false },
  ],
};

export function getNavForRole(role: Role): NavItem[] {
  if (role === "admin") return ROLE_NAVIGATION.admin;
  if (role === "coach") return ROLE_NAVIGATION.coach;
  return ROLE_NAVIGATION.user;
}
