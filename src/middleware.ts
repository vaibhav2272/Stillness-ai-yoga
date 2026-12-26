import { NextResponse, type NextRequest } from "next/server";
import { PREVIEW_ROLE_COOKIE, ROLE_HOME_ROUTES } from "@/config/site";
import { canAccessRoute, isPendingOrRejectedCoach } from "@/lib/permissions";
import type { Role } from "@/types/auth";

const PROTECTED_PREFIXES = ["/user", "/coach", "/admin"];

const VALID_ROLES: Role[] = [
  "user",
  "pending_coach",
  "coach",
  "rejected_coach",
  "admin",
];

/**
 * Route protection stub.
 * Currently inactive when no auth session cookie exists so you can freely
 * preview the scaffolded routes. Once auth is connected, enforce redirects
 * unconditionally using your verified session token.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  if (!isProtected) {
    return NextResponse.next();
  }

  // Optional dev-only preview cookie check to test pending_coach gating
  if (process.env.NODE_ENV !== "production") {
    const previewRole = request.cookies.get(PREVIEW_ROLE_COOKIE)?.value as Role | undefined;
    if (previewRole && VALID_ROLES.includes(previewRole)) {
      if (isPendingOrRejectedCoach(previewRole)) {
        return NextResponse.redirect(new URL("/pending-approval", request.url));
      }

      // Allow admin to inspect any dashboard area during development preview
      if (!canAccessRoute(previewRole, pathname) && previewRole !== "admin") {
        return NextResponse.redirect(new URL(ROLE_HOME_ROUTES[previewRole], request.url));
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/user/:path*", "/coach/:path*", "/admin/:path*"],
};
