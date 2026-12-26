import { AppShell } from "@/components/layout/app-shell";
import { getSession } from "@/lib/auth";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await getSession("user");
  const showRolePreview = process.env.NODE_ENV !== "production";

  return (
    <AppShell user={user} showRolePreview={showRolePreview}>
      {children}
    </AppShell>
  );
}
