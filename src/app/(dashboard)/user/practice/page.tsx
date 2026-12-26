import * as React from "react";
import { Loader2 } from "lucide-react";
import { PracticeSession } from "@/components/practice/practice-session";
import { Card, CardContent } from "@/components/ui/card";

export default function UserPracticePage() {
  return (
    <React.Suspense
      fallback={
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-16 text-sm text-slate-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading practice player…
          </CardContent>
        </Card>
      }
    >
      <PracticeSession />
    </React.Suspense>
  );
}
