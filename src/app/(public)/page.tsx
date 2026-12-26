import Link from "next/link";
import { ArrowRight, Sparkles, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const ROLE_CARDS = [
  {
    title: "Client (User)",
    description:
      "Discover guided yoga flows, strength exercises, and breathing sessions with live alignment scoring and calm voice coaching.",
    href: "/register",
    cta: "Start as a client",
    icon: Sparkles,
  },
  {
    title: "Coach",
    description:
      "Create and share custom yoga, rep-based exercise, and guided breathing routines using live camera or video capture.",
    href: "/register",
    cta: "Apply as a coach",
    icon: Users,
  },
];

export default function LandingPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
      <div className="max-w-2xl">
        <Badge tone="sage">AI-guided wellness</Badge>
        <h1 className="mt-5 text-3xl font-semibold tracking-tight text-slate-ink sm:text-5xl sm:leading-[1.12]">
          Mindful AI yoga &amp; movement, guided in your browser.
        </h1>
        <p className="mt-4 text-base leading-relaxed text-slate-body sm:text-lg">
          Practice calming yoga flows, rep-based exercises, and paced breathing with
          real-time posture feedback and gentle voice cues on both laptop and mobile.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/register"
            className="inline-flex h-12 items-center gap-2 rounded-xl bg-sage-500 px-5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-sage-600"
          >
            Get started
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/login"
            className="inline-flex h-12 items-center rounded-xl border border-border-soft bg-surface px-5 text-sm font-medium text-slate-ink transition-colors hover:bg-surface-muted"
          >
            Sign in
          </Link>
        </div>
      </div>

      <section className="mt-14 grid gap-4 sm:grid-cols-2">
        {ROLE_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <Card
              key={card.title}
              className="flex flex-col justify-between transition-shadow hover:shadow-[var(--shadow-soft)]"
            >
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
