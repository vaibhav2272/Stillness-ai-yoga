"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { sendEmailVerification } from "firebase/auth";
import { AlertCircle, CheckCircle2, Loader2, MailCheck, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/context/auth-context";
import { getAuthErrorMessage } from "@/lib/auth-errors";
import { auth } from "@/lib/firebase";
import { syncEmailVerifiedStatus } from "@/lib/firestore-users";
import { getHomeRouteForRole } from "@/lib/permissions";

export default function VerifyEmailPage() {
  const router = useRouter();
  const { user, profile, loading, isFirebaseConfigured, refreshProfile, logout } = useAuth();

  const [resending, setResending] = React.useState(false);
  const [checking, setChecking] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function handleResend() {
    setError(null);
    setMessage(null);

    if (!isFirebaseConfigured || !auth?.currentUser) {
      setError("Sign in first to resend a verification email.");
      return;
    }

    setResending(true);
    try {
      await sendEmailVerification(auth.currentUser);
      setMessage("Verification email sent. Please check your inbox and spam folder.");
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setResending(false);
    }
  }

  async function handleRefresh() {
    setError(null);
    setMessage(null);

    if (!isFirebaseConfigured || !auth?.currentUser) {
      setError("Sign in first to check your verification status.");
      return;
    }

    setChecking(true);
    try {
      await auth.currentUser.reload();
      const refreshedUser = auth.currentUser;

      if (!refreshedUser.emailVerified) {
        setError("Your email is not verified yet. Click the link in your inbox, then try again.");
        return;
      }

      await syncEmailVerifiedStatus(refreshedUser.uid, true);
      const nextProfile = await refreshProfile();
      setMessage("Email verified! Redirecting you now...");

      router.push(getHomeRouteForRole(nextProfile?.role ?? profile?.role ?? "user"));
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setChecking(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="mb-2 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-sage-50 text-sage-600">
          <MailCheck className="h-5 w-5" />
        </div>
        <CardTitle>Verify your email</CardTitle>
        <CardDescription>
          {user?.email
            ? `We sent a verification link to ${user.email}. Open the email and click the link to activate your account.`
            : "Check your inbox and click the verification link sent to your email address before continuing."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {!isFirebaseConfigured && (
          <div className="flex items-start gap-2.5 rounded-xl border border-status-pending-border bg-status-pending-bg px-3.5 py-3 text-xs leading-relaxed text-status-pending-fg">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Firebase keys are not set yet. Add them to <code className="font-mono">.env.local</code>{" "}
              to test live email verification.
            </span>
          </div>
        )}

        {message && (
          <div className="flex items-start gap-2 rounded-xl border border-sage-200 bg-sage-50 px-3.5 py-2.5 text-xs leading-relaxed text-sage-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sage-600" />
            <span>{message}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-status-rejected-border bg-status-rejected-bg px-3.5 py-2.5 text-xs leading-relaxed text-status-rejected-fg"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <Button
            type="button"
            onClick={handleRefresh}
            disabled={checking || loading}
            className="w-full"
          >
            {checking ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            I have verified — Refresh
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={handleResend}
            disabled={resending || loading}
            className="w-full"
          >
            {resending && <Loader2 className="h-4 w-4 animate-spin" />}
            Resend Verification Email
          </Button>
        </div>

        <div className="flex items-center justify-between border-t border-border-soft pt-4 text-sm">
          {user ? (
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push("/login");
              }}
              className="cursor-pointer text-slate-muted hover:text-slate-ink"
            >
              Sign out
            </button>
          ) : (
            <Link href="/login" className="font-medium text-sage-700 hover:underline">
              Back to sign in
            </Link>
          )}
          <Link href="/" className="text-slate-muted hover:text-slate-ink">
            Home
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
