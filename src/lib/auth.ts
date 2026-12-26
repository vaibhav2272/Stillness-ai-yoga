import { cookies } from "next/headers";
import { APPROVED_COACH_FEATURES, LOCKED_COACH_FEATURES } from "@/config/features";
import { PREVIEW_ROLE_COOKIE } from "@/config/site";
import type { Role, Session, UserProfile } from "@/types/auth";

const VALID_ROLES: Role[] = [
  "user",
  "pending_coach",
  "coach",
  "rejected_coach",
  "admin",
];

function isValidRole(value: string | undefined): value is Role {
  return Boolean(value && VALID_ROLES.includes(value as Role));
}

/**
 * Provider-agnostic mock profile builder used when Firebase env vars are not
 * configured yet so you can inspect every role's base layout locally.
 */
function buildPreviewUser(role: Role): UserProfile {
  const names: Record<Role, string> = {
    user: "Maya Lin",
    pending_coach: "Jordan Patel",
    coach: "Elena Brooks",
    rejected_coach: "Samira Rao",
    admin: "Alex Rivera",
  };

  return {
    uid: `preview-${role}`,
    name: names[role],
    email: `${role.replace("_", ".")}@stillness.local`,
    role,
    emailVerified: role !== "pending_coach",
    coachFeatures:
      role === "coach"
        ? { ...APPROVED_COACH_FEATURES }
        : { ...LOCKED_COACH_FEATURES },
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

/**
 * Server-side preview session helper.
 * Live auth state is managed client-side by Firebase Auth inside `src/context/auth-context.tsx`.
 */
export async function getSession(fallbackRole: Role = "user"): Promise<Session> {
  if (process.env.NODE_ENV !== "production") {
    const cookieStore = await cookies();
    const previewRole = cookieStore.get(PREVIEW_ROLE_COOKIE)?.value;
    if (isValidRole(previewRole)) {
      return { user: buildPreviewUser(previewRole) };
    }
  }

  return { user: buildPreviewUser(fallbackRole) };
}
