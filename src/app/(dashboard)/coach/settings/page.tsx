import { Settings } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";

export default function CoachSettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Coach Settings"
        description="Coach profile, availability, and teaching focus preferences."
      />
      <EmptyState
        icon={<Settings className="h-5 w-5" />}
        title="Coach settings placeholder"
        description="Bio, certifications, and client intake preferences will live here."
      />
    </div>
  );
}
