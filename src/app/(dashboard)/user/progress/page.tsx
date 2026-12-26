import { Activity } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";

export default function UserProgressPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Progress"
        description="History and consistency shell for completed client practices."
      />
      <EmptyState
        icon={<Activity className="h-5 w-5" />}
        title="Progress history placeholder"
        description="Weekly minutes, session logs, and mobility milestones will appear here."
      />
    </div>
  );
}
