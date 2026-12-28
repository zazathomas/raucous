import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { ApiError, fetchClubMe } from "../lib/api";
import {
  clearClubAuth,
  getSavedClubAuth,
  getSoundMuted,
  saveClubAuth,
  setSoundMuted,
} from "../lib/storage";
import type { StoredClubAuth } from "../lib/storage";

export interface ClubAuthContextValue {
  clubAuth: StoredClubAuth | null;
  setClubAuth: (next: StoredClubAuth | null) => void;
  soundMuted: boolean;
  toggleSoundMuted: () => void;
}

const ClubAuthContext = createContext<ClubAuthContextValue | null>(null);

export function ClubAuthProvider({ children }: { children: ReactNode }) {
  const [clubAuth, setClubAuthState] = useState<StoredClubAuth | null>(() => getSavedClubAuth());
  const [soundMuted, setSoundMutedState] = useState<boolean>(() => getSoundMuted());
  const activeTokenRef = useRef<string | null>(clubAuth?.token ?? null);

  const setClubAuth = useCallback((next: StoredClubAuth | null) => {
    activeTokenRef.current = next?.token ?? null;
    setClubAuthState(next);
    if (next) {
      saveClubAuth(next);
    } else {
      clearClubAuth();
    }
  }, []);

  const toggleSoundMuted = useCallback(() => {
    setSoundMutedState((prev) => {
      const next = !prev;
      setSoundMuted(next);
      return next;
    });
  }, []);

  // Gently verify a stored club token on mount; clear it if the server rejects it.
  useEffect(() => {
    const stored = getSavedClubAuth();
    if (!stored) {
      return;
    }
    let cancelled = false;

    fetchClubMe(stored.token)
      .then((profile) => {
        if (cancelled || activeTokenRef.current !== stored.token) {
          return;
        }
        if (!profile) {
          activeTokenRef.current = null;
          clearClubAuth();
          setClubAuthState(null);
          return;
        }
        const refreshed: StoredClubAuth = { profile, token: stored.token };
        saveClubAuth(refreshed);
        setClubAuthState(refreshed);
      })
      .catch((error: unknown) => {
        if (cancelled || activeTokenRef.current !== stored.token) {
          return;
        }
        if (
          error instanceof ApiError &&
          (error.status === 401 || error.status === 403 || error.status === 404)
        ) {
          activeTokenRef.current = null;
          clearClubAuth();
          setClubAuthState(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo<ClubAuthContextValue>(
    () => ({ clubAuth, setClubAuth, soundMuted, toggleSoundMuted }),
    [clubAuth, setClubAuth, soundMuted, toggleSoundMuted],
  );

  return <ClubAuthContext.Provider value={value}>{children}</ClubAuthContext.Provider>;
}

export function useClubAuth(): ClubAuthContextValue {
  const context = useContext(ClubAuthContext);
  if (!context) {
    throw new Error("useClubAuth must be used inside <ClubAuthProvider>");
  }
  return context;
}
