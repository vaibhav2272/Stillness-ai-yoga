"use client";

import { useRouter } from "next/navigation";
import { PREVIEW_ROLE_COOKIE, ROLE_HOME_ROUTES, ROLE_LABELS } from "@/config/site";
import type { Role } from "@/types/auth";

const PREVIEW_OPTIONS: Role[] = [
  "user",
  "pending_coach",
  "coach",
  "rejected_coach",
  "admin",
];

export interface RolePreviewSwitcherProps {
  currentRole: Role;
}

/**
 * Dev-only switcher for previewing every role's base layout without real auth.
 */
export function RolePreviewSwitcher({ currentRole }: RolePreviewSwitcherProps) {
  const router = useRouter();

  function handleChange(nextRole: Role) {
    document.cookie = `${PREVIEW_ROLE_COOKIE}=${nextRole}; path=/; max-age=86400; SameSite=Lax`;
    router.push(ROLE_HOME_ROUTES[nextRole]);
    router.refresh();
  }

  return (
    <label className="inline-flex items-center gap-2 text-xs text-slate-muted">
      <span className="hidden sm:inline font-medium">Preview role:</span>
      <select
        aria-label="Preview role"
        value={currentRole}
        onChange={(event) => handleChange(event.target.value as Role)}
        className="h-9 rounded-lg border border-border-soft bg-surface px-2.5 text-xs font-medium text-slate-ink transition-colors hover:bg-surface-muted focus:border-sage-400 focus:outline-none cursor-pointer"
      >
        {PREVIEW_OPTIONS.map((role) => (
          <option key={role} value={role}>
            {ROLE_LABELS[role]}
          </option>
        ))}
      </select>
    </label>
  );
}
