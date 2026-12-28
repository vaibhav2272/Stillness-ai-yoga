"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  updateProfile,
} from "firebase/auth";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { SpamCheck } from "@/components/shared/spam-check";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/auth-context";
import { getAuthErrorMessage } from "@/lib/auth-errors";
import { auth } from "@/lib/firebase";
import {
  createUserProfile,
  setRegistrationInProgress,
} from "@/lib/firestore-users";
import { cn } from "@/lib/utils";

type SignupRole = "user" | "pending_coach";

export default function RegisterPage() {
  const router = useRouter();
  const { isFirebaseConfigured, refreshProfile } = useAuth();
  const turnstileEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());

  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [signupRole, setSignupRole] = React.useState<SignupRole>("user");
  const [spamState, setSpamState] = React.useState<{ verified: boolean; token: string | null }>({
    verified: false,
    token: null,
  });
  const [resetSignal, setResetSignal] = React.useState(0);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleVerifyChange = React.useCallback(
    (state: { verified: boolean; token: string | null }) => {
      setSpamState(state);
    },
    [],
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Please enter your full name.");
      return;
    }

    if (!spamState.verified || !spamState.token) {
      setError("Please complete the human verification check.");
      return;
    }

    if (!isFirebaseConfigured || !auth) {
      setError(
        "Firebase is not configured yet. Copy .env.local.example to .env.local and add your Firebase keys to create real accounts.",
      );
      return;
    }

    setSubmitting(true);
    setRegistrationInProgress(true);

    try {
      // Verify Turnstile server-side when configured.
      if (turnstileEnabled) {
        const verifyRes = await fetch("/api/auth/verify-turnstile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: spamState.token }),
        });

        const verifyData = (await verifyRes.json()) as { success?: boolean; error?: string };
        if (!verifyRes.ok || !verifyData.success) {
          setResetSignal((count) => count + 1);
          throw new Error(verifyData.error ?? "Human verification failed. Please retry.");
        }
      }

      const credential = await createUserWithEmailAndPassword(
        auth,
        email.trim(),
        password,
      );

      await updateProfile(credential.user, { displayName: name.trim() });

      // Explicitly await Firestore profile creation so any error (e.g. permission-denied)
      // surfaces clearly to the user instead of leaving an orphaned Auth account silently.
      try {
        await createUserProfile({
          uid: credential.user.uid,
          name: name.trim(),
          email: email.trim(),
          role: signupRole,
          emailVerified: Boolean(credential.user.emailVerified),
        });
      } catch (profileErr) {
        throw new Error(
          `Account created, but saving your profile failed: ${getAuthErrorMessage(profileErr)}`,
        );
      }

      try {
        await sendEmailVerification(credential.user);
      } catch (verifyErr) {
        // Non-fatal: user can click "Resend Verification Email" on /verify-email.
        console.warn("Initial verification email failed:", verifyErr);
      }

      setRegistrationInProgress(false);
      await refreshProfile();

      router.push("/verify-email");
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setRegistrationInProgress(false);
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create account</CardTitle>
        <CardDescription>
          Join Stillness AI as a client or apply to become a coach.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {!isFirebaseConfigured && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-status-pending-border bg-status-pending-bg px-3.5 py-3 text-xs leading-relaxed text-status-pending-fg">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Firebase keys are not set yet. Copy{" "}
              <code className="font-mono">.env.local.example</code> to{" "}
              <code className="font-mono">.env.local</code> to enable live sign-up.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-body">
              Account type
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSignupRole("user")}
                className={cn(
                  "flex min-h-12 cursor-pointer flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                  signupRole === "user"
                    ? "border-sage-500 bg-sage-50 text-sage-800"
                    : "border-border-soft bg-canvas text-slate-body hover:bg-surface-muted",
                )}
              >
                <span className="flex w-full items-center justify-between text-sm font-medium">
                  I am a User
                  {signupRole === "user" && (
                    <CheckCircle2 className="h-4 w-4 text-sage-600" />
                  )}
                </span>
                <span className="mt-0.5 text-[11px] text-slate-muted">
                  Practice routines
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSignupRole("pending_coach")}
                className={cn(
                  "flex min-h-12 cursor-pointer flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                  signupRole === "pending_coach"
                    ? "border-sage-500 bg-sage-50 text-sage-800"
                    : "border-border-soft bg-canvas text-slate-body hover:bg-surface-muted",
                )}
              >
                <span className="flex w-full items-center justify-between text-sm font-medium">
                  I am a Coach
                  {signupRole === "pending_coach" && (
                    <CheckCircle2 className="h-4 w-4 text-sage-600" />
                  )}
                </span>
                <span className="mt-0.5 text-[11px] text-slate-muted">
                  Requires admin approval
                </span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="register-name" className="text-xs font-medium text-slate-body">
              Full name
            </label>
            <Input
              id="register-name"
              name="name"
              type="text"
              autoComplete="name"
              placeholder="Maya Lin"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="register-email" className="text-xs font-medium text-slate-body">
              Email address
            </label>
            <Input
              id="register-email"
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
            <label htmlFor="register-password" className="text-xs font-medium text-slate-body">
              Password
            </label>
            <Input
              id="register-password"
              name="password"
              type="password"
              autoComplete="new-password"
              placeholder="At least 6 characters"
              minLength={6}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </div>

          <SpamCheck
            onVerifyChange={handleVerifyChange}
            resetSignal={resetSignal}
          />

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
            {submitting
              ? "Creating account..."
              : signupRole === "pending_coach"
                ? "Apply as Coach"
                : "Create Client Account"}
          </Button>
        </form>

        <div className="mt-5 flex items-center justify-between border-t border-border-soft pt-4 text-sm">
          <Link href="/login" className="font-medium text-sage-700 hover:underline">
            Already have an account?
          </Link>
          <Link href="/" className="text-slate-muted hover:text-slate-ink">
            Back home
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
