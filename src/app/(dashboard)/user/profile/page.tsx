import { User } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";

export default function UserProfilePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile"
        description="Client account details, wellness preferences, and accessibility settings."
      />
      <EmptyState
        icon={<User className="h-5 w-5" />}
        title="Profile settings placeholder"
        description="Practice goals, preferred session lengths, and notification controls will live here."
      />
    </div>
  );
}
