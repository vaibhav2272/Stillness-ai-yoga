# Stillness AI — Yoga & Exercise Platform

Responsive AI yoga and exercise platform built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS v4**, and **Firebase (Auth + Cloud Firestore)**, styled in a calm wellness palette (soft slate, sage green, warm white).

## Roles & RBAC

- **`user`**: Clients who browse routines, practice with AI guidance, and track progress (`/user/*`).
- **`pending_coach` / `rejected_coach`**: Coach applicants gated on `/pending-approval` until reviewed by an admin.
- **`coach`**: Approved coaches with tools gated by per-coach Firestore feature flags:
  - `canCreateRoutines`
  - `canUploadVideos`
  - `canViewClients`
- **`admin`**: Reviews `pending_coach` requests (`/admin/coaches`) and toggles coach feature flags (`/admin/features`).

## Getting Started

1. Install dependencies:

```bash
npm install
```

2. Copy `.env.local.example` to `.env.local` and fill in your Firebase Web App credentials:

```env
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...

# Optional Cloudflare Turnstile (falls back to a dev checkbox when omitted)
NEXT_PUBLIC_TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=
```

> **Preview mode:** Until Firebase keys are filled in, the dashboard keeps the dev-only **Preview role** selector active so you can inspect every role's layout locally.

3. In Firebase Console:
   - Enable **Authentication → Sign-in method → Email/Password**.
   - Create a **Cloud Firestore** database.
   - Paste the contents of [`firestore.rules`](./firestore.rules) into **Firestore → Rules** and click **Publish**.

4. Start the dev server:

```bash
npm run dev
```

*(On Windows PowerShell with default execution policy, use `npm.cmd run dev`.)*

## Make Your Own Account an Admin (1 Minute)

1. Run the app and register your own account at `/register` (choose **I am a User** or **I am a Coach**).
2. Click the verification link sent to your email (optional for admin, recommended).
3. Open **Firebase Console → Firestore Database → Data → `users`**.
4. Click your user document (matching your UID from **Authentication → Users**).
5. Edit the `role` field from `user` (or `pending_coach`) to **`admin`** and click **Update**.
6. Refresh the app or sign back in — you will be routed straight to `/admin`, where you can approve/reject coaches and toggle their `coachFeatures`.
