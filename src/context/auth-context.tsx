"use client";

import * as React from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { auth, isFirebaseConfigured } from "@/lib/firebase";
import {
  ensureUserProfile,
  fetchUserProfile,
  isRegistrationInProgress,
} from "@/lib/firestore-users";
import type { UserProfile } from "@/types/auth";

export interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  isFirebaseConfigured: boolean;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<User | null>(null);
  const [profile, setProfile] = React.useState<UserProfile | null>(null);
  const [loading, setLoading] = React.useState<boolean>(isFirebaseConfigured);

  const loadProfile = React.useCallback(
    async (firebaseUser: User | null, allowAutoCreate = true) => {
      if (!firebaseUser) {
        setProfile(null);
        return null;
      }

      try {
        // Avoid racing with /register while it writes a coach applicant's `pending_coach` doc.
        const nextProfile =
          allowAutoCreate && !isRegistrationInProgress()
            ? await ensureUserProfile(firebaseUser)
            : await fetchUserProfile(firebaseUser.uid);

        setProfile(nextProfile);
        return nextProfile;
      } catch {
        setProfile(null);
        return null;
      }
    },
    [],
  );

  React.useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      await loadProfile(firebaseUser, !isRegistrationInProgress());
      setLoading(false);
    });

    return () => unsubscribe();
  }, [loadProfile]);

  const refreshProfile = React.useCallback(async () => {
    if (!isFirebaseConfigured || !auth?.currentUser) {
      return null;
    }
    await auth.currentUser.reload();
    const updatedUser = auth.currentUser;
    setUser(updatedUser);
    return loadProfile(updatedUser, true);
  }, [loadProfile]);

  const logout = React.useCallback(async () => {
    if (isFirebaseConfigured && auth) {
      await signOut(auth);
    }
    setUser(null);
    setProfile(null);
  }, []);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      loading,
      isFirebaseConfigured,
      logout,
      refreshProfile,
    }),
    [user, profile, loading, logout, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside <AuthProvider>.");
  }
  return context;
}
