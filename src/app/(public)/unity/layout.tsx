import { UnityProvider } from "@/context/unity-context";
import { UnityShell } from "@/components/unity/unity-shell";

export default function PublicUnityLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-6xl px-3 py-5 sm:px-6 sm:py-8 lg:px-8">
      <UnityProvider>
        <UnityShell basePath="/unity">{children}</UnityShell>
      </UnityProvider>
    </div>
  );
}
