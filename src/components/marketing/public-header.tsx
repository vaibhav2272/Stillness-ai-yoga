import Link from "next/link";
import { Logo } from "@/components/shared/logo";

export function PublicHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border-soft/80 bg-canvas/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Logo href="/" />
        <nav className="flex items-center gap-2 sm:gap-3">
          <Link
            href="/login"
            className="inline-flex h-10 items-center rounded-xl px-3.5 text-sm font-medium text-slate-body transition-colors hover:bg-surface-muted hover:text-slate-ink"
          >
            Sign in
          </Link>
          <Link
            href="/register"
            className="inline-flex h-10 items-center rounded-xl bg-sage-500 px-4 text-sm font-medium text-white shadow-xs transition-colors hover:bg-sage-600"
          >
            Get started
          </Link>
        </nav>
      </div>
    </header>
  );
}
