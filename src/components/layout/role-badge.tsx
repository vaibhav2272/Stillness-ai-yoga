import { Badge, type BadgeTone } from "@/components/ui/badge";
import { ROLE_LABELS } from "@/config/site";
import type { Role } from "@/types/auth";

const ROLE_TONE: Record<Role, BadgeTone> = {
  user: "slate",
  pending_coach: "pending",
  coach: "sage",
  rejected_coach: "rejected",
  admin: "admin",
};

export interface RoleBadgeProps {
  role: Role;
  className?: string;
}

export function RoleBadge({ role, className }: RoleBadgeProps) {
  return (
    <Badge tone={ROLE_TONE[role]} className={className}>
      {ROLE_LABELS[role]}
    </Badge>
  );
}
