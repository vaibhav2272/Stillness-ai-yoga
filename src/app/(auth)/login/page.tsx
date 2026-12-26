"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/auth-context";
import { getAuthErrorMessage } from "@/lib/auth-errors";
import { auth } from "@/lib/firebase";
import { fetchUserProfile } from "@/lib/firestore-users";
import { getHomeRouteForRole } from "@/lib/permissions";

export default function LoginPage() {
  const router = useRouter();
  const { isFirebaseConfigured, refreshProfile } = useAuth();

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!isFirebaseConfigured || !auth) {
      setError(
        "Firebase is not configured yet. Add your keys in .env.local to sign in, or use preview mode.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password,
      );

      const profile = await fetchUserProfile(credential.user.uid);
      await refreshProfile();

      if (!profile) {
        setError("Account profile not found in Firestore. Please contact support.");
        return;
      }

      if (!credential.user.emailVerified && profile.role !== "admin") {
        router.push("/verify-email");
        return;
      }

      router.push(getHomeRouteForRole(profile.role));
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>
          Welcome back. Sign in to continue to your calm workspace.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!isFirebaseConfigured && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-status-pending-border bg-status-pending-bg px-3.5 py-3 text-xs leading-relaxed text-status-pending-fg">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Firebase keys are not set yet. Use{" "}
              <Link href="/user" className="font-semibold underline">
                preview mode
              </Link>{" "}
              to test every role layout right away.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="login-email" className="text-xs font-medium text-slate-body">
              Email address
            </label>
            <Input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="login-password" className="text-xs font-medium text-slate-body">
              Password
            </label>
            <Input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-status-rejected-border bg-status-rejected-bg px-3.5 py-2.5 text-xs leading-relaxed text-status-rejected-fg"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <Button type="submit" disabled={submitting} className="w-full">
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign in
          </Button>
        </form>

        <div className="mt-5 flex items-center justify-between border-t border-border-soft pt-4 text-sm">
          <Link href="/register" className="font-medium text-sage-700 hover:underline">
            Create an account
          </Link>
          <Link href="/user" className="text-slate-muted hover:text-slate-ink">
            Skip to preview →
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
