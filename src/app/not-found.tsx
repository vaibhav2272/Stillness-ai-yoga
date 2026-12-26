import Link from "next/link";
import { Logo } from "@/components/shared/logo";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 text-center">
      <Logo href="/" />
      <p className="mt-8 text-xs font-semibold tracking-widest text-sage-600 uppercase">
        404
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-ink">
        Page not found
      </h1>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-muted">
        The route you are looking for does not exist in this workspace yet.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex h-11 items-center rounded-xl bg-sage-500 px-5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-sage-600"
      >
        Return home
      </Link>
    </div>
  );
}
