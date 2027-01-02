import { ROLE_HOME_ROUTES } from "@/config/site";
import type { Role, UserProfile } from "@/types/auth";
import type { CoachFeatureKey } from "@/types/features";

export function isCoachApproved(user: Pick<UserProfile, "role">): boolean {
  return user.role === "coach";
}

export function isPendingOrRejectedCoach(role: Role): boolean {
  return role === "pending_coach" || role === "rejected_coach";
}

export function getHomeRouteForRole(role: Role): string {
  return ROLE_HOME_ROUTES[role];
}

export function canAccessRoute(role: Role, pathname: string): boolean {
  if (pathname.startsWith("/admin")) return role === "admin";
  if (pathname.startsWith("/coach")) return role === "coach" || role === "admin";
  // Unity is shared by any verified signed-in user, coach, or admin.
  if (pathname.startsWith("/user/unity")) {
    return role === "user" || role === "coach" || role === "admin";
  }
  if (pathname.startsWith("/user")) return role === "user" || role === "admin";
  if (pathname.startsWith("/pending-approval")) return isPendingOrRejectedCoach(role);
  return true;
}

export function hasCoachFeature(
  user: Pick<UserProfile, "role" | "coachFeatures">,
  feature: CoachFeatureKey,
): boolean {
  if (user.role === "admin") return true;
  if (user.role !== "coach") return false;
  return Boolean(user.coachFeatures?.[feature]);
}
