import { Settings } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";

export default function AdminSettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Settings"
        description="Global defaults, AI configuration, and onboarding policies."
      />
      <EmptyState
        icon={<Settings className="h-5 w-5" />}
        title="Platform settings placeholder"
        description="Default coach feature flags, rate limits, and wellness branding options will live here."
      />
    </div>
  );
}
