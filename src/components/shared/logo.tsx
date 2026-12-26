import Link from "next/link";
import { Leaf } from "lucide-react";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

export interface LogoProps {
  href?: string;
  className?: string;
  compact?: boolean;
}

export function Logo({ href = "/", className, compact = false }: LogoProps) {
  const content = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sage-500 text-white shadow-xs">
        <Leaf className="h-4.5 w-4.5" strokeWidth={2} />
      </span>
      {!compact && (
        <span className="text-base font-semibold tracking-tight text-slate-ink">
          {siteConfig.name}
        </span>
      )}
    </span>
  );

  if (!href) return content;
  return (
    <Link href={href} className="inline-flex items-center focus-visible:rounded-xl">
      {content}
    </Link>
  );
}
