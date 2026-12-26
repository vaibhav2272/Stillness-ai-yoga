import { Logo } from "@/components/shared/logo";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-12 sm:px-6">
      <div className="mb-8">
        <Logo href="/" />
      </div>
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
