import Link from "next/link";
import { ArrowRight, ShieldCheck, Sparkles, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const ROLE_CARDS = [
  {
    title: "Client (user)",
    description:
      "Calm practice space for discovering routines, running AI-guided sessions, and tracking progress.",
    href: "/user",
    cta: "Open user layout",
    icon: Sparkles,
  },
  {
    title: "Coach (pending → approved)",
    description:
      "New applicants wait on the pending approval screen until promoted by an admin. Tools respect feature toggles.",
    href: "/coach",
    cta: "Open coach layout",
    icon: Users,
  },
  {
    title: "Admin (you)",
    description:
      "Review pending_coach applications, approve or reject coaches, and toggle per-coach feature access.",
    href: "/admin",
    cta: "Open admin layout",
    icon: ShieldCheck,
  },
];

export default function LandingPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
      <div className="max-w-2xl">
        <Badge tone="sage">Base layout ready</Badge>
        <h1 className="mt-5 text-3xl font-semibold tracking-tight text-slate-ink sm:text-5xl sm:leading-[1.12]">
          Mindful AI yoga &amp; movement, built for three roles.
        </h1>
        <p className="mt-4 text-base leading-relaxed text-slate-body sm:text-lg">
          This starter shell sets up the responsive desktop and mobile navigation,
          calm sage and slate styling, and role-gated route architecture before
          feature development begins.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/user"
            className="inline-flex h-12 items-center gap-2 rounded-xl bg-sage-500 px-5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-sage-600"
          >
            Preview dashboards
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/pending-approval"
            className="inline-flex h-12 items-center rounded-xl border border-border-soft bg-surface px-5 text-sm font-medium text-slate-ink transition-colors hover:bg-surface-muted"
          >
            View pending_coach gate
          </Link>
        </div>
      </div>

      <section className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ROLE_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.href} className="flex flex-col justify-between transition-shadow hover:shadow-[var(--shadow-soft)]">
              <CardHeader>
                <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sage-50 text-sage-600">
                  <Icon className="h-5 w-5" />
                </div>
                <CardTitle>{card.title}</CardTitle>
                <CardDescription>{card.description}</CardDescription>
              </CardHeader>
              <div className="px-5 pb-5 sm:px-6 sm:pb-6">
                <Link
                  href={card.href}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-sage-700 hover:text-sage-800"
                >
                  {card.cta}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </Card>
          );
        })}
      </section>
    </div>
  );
}
