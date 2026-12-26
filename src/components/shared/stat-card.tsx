import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  className?: string;
}

export function StatCard({ label, value, hint, className }: StatCardProps) {
  return (
    <Card className={cn("overflow-hidden", className)}>
      <CardContent className="p-5">
        <p className="text-xs font-medium tracking-wide text-slate-muted uppercase">
          {label}
        </p>
        <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-ink">
          {value}
        </p>
        {hint && <p className="mt-1 text-xs text-slate-muted">{hint}</p>}
      </CardContent>
    </Card>
  );
}
