import { Users } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";

export default function AdminUsersPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Users Directory"
        description="View registered clients, coaches, and account statuses."
      />
      <EmptyState
        icon={<Users className="h-5 w-5" />}
        title="Users table placeholder"
        description="Searchable client and coach directory will appear here once connected to your data layer."
      />
    </div>
  );
}
