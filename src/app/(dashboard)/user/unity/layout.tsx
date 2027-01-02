import { UnityProvider } from "@/context/unity-context";
import { UnityShell } from "@/components/unity/unity-shell";

export default function UnityLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <UnityProvider>
      <UnityShell>{children}</UnityShell>
    </UnityProvider>
  );
}
