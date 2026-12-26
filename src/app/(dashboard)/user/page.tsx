import { Compass, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { RoleBadge } from "@/components/layout/role-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { StatCard } from "@/components/shared/stat-card";

export default function UserDashboardPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Client Home"
        description="Placeholder shell for your daily calm practice, recommended routines, and AI session guidance."
        badge={<RoleBadge role="user" />}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Weekly sessions" value="—" hint="Connect practice history" />
        <StatCard label="Mindful minutes" value="—" hint="Tracked after each flow" />
        <StatCard label="Active streak" value="—" hint="Daily gentle consistency" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <EmptyState
          icon={<Sparkles className="h-5 w-5" />}
          title="Today's AI practice"
          description="Your guided yoga and exercise player will appear here once feature code is added."
        />
        <EmptyState
          icon={<Compass className="h-5 w-5" />}
          title="Assigned & saved routines"
          description="Browse routines curated by approved coaches or tailored by AI."
        />
      </div>
    </div>
  );
}
