import { PendingApprovalView } from "@/components/auth/pending-approval-view";
import { getSession } from "@/lib/auth";

export default async function PendingApprovalPage() {
  const { user } = await getSession("pending_coach");
  return <PendingApprovalView previewRole={user.role} />;
}
