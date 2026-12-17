"use client";

import { customerErrorMessage, reportCustomerError } from '@/lib/customer-errors';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { auth } from '@/lib/firebase';
import { User as FirebaseUser } from "firebase/auth";

import {
  setupAuthListener,
  getCurrentUser,
  getBusinessInfo,
  signOut,
} from "@/lib/auth.service";

import { BusinessUser, Business } from "@/types/database";
import { withTimeout } from '@/lib/with-timeout';

const ACCOUNT_LOAD_TIMEOUT_MS = 20_000;
const ACCOUNT_TIMEOUT_MESSAGE = 'Det tok for lang tid å hente kontoen. Kontroller nettforbindelsen og prøv igjen.';

interface AuthContextType {
  firebaseUser: FirebaseUser | null;
  dbUser: BusinessUser | null;
  business: Business | null;
  loading: boolean;
  error: string | null;
  isAuthenticated: boolean;
  logout: () => Promise<void>;
  refreshBusiness: () => Promise<void>;
  refreshCurrentUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [dbUser, setDbUser] = useState<BusinessUser | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const accountRequest = useRef(0);
  const readyUid = useRef<string | null>(null);

  const loadAccount = useCallback(async (authUser: FirebaseUser | null) => {
    const request = ++accountRequest.current;
    const refreshing = authUser?.emailVerified && readyUid.current === authUser.uid;
    setFirebaseUser(authUser);
    setError(null);
    if (!refreshing) {
      readyUid.current = null;
      setLoading(true);
      setDbUser(null);
      setBusiness(null);
    }

    let profile: BusinessUser | null = null;
    try {
      if (!authUser) return;
      // Refresh account metadata as verification can happen in another tab.
      await withTimeout(authUser.reload(), ACCOUNT_LOAD_TIMEOUT_MS, ACCOUNT_TIMEOUT_MESSAGE);
      if (request !== accountRequest.current) return;
      if (!authUser.emailVerified) throw new Error('Verifiser e-postadressen din før du åpner arbeidsområdet.');
      await withTimeout(authUser.getIdToken(true), ACCOUNT_LOAD_TIMEOUT_MS, ACCOUNT_TIMEOUT_MESSAGE);
      if (request !== accountRequest.current) return;
      await withTimeout((async () => {
        const user = await getCurrentUser(authUser);
        if (request !== accountRequest.current) return;
        profile = user;
        const biz = user?.businessId ? await getBusinessInfo(user.businessId) : null;
        if (request !== accountRequest.current) return;
        // Publish the refreshed membership and workspace together.
        readyUid.current = user ? authUser.uid : null;
        setDbUser(user);
        setBusiness(biz);
      })(), ACCOUNT_LOAD_TIMEOUT_MS, ACCOUNT_TIMEOUT_MESSAGE);
    } catch (err) {
      if (request !== accountRequest.current) return;
      accountRequest.current += 1;
      readyUid.current = null;
      setDbUser(profile);
      setBusiness(null);
      reportCustomerError(err, 'load-account');
      setError(authUser && !authUser.emailVerified ? 'Verifiser e-postadressen din.' : customerErrorMessage(err));
      setLoading(false);
    } finally {
      if (request === accountRequest.current) setLoading(false);
    }
  }, []);

  const refreshBusiness = useCallback(async () => {
    if (!dbUser?.businessId) return;
    const request = accountRequest.current;

    try {
      const biz = await getBusinessInfo(dbUser.businessId);
      if (request !== accountRequest.current) return;
      setBusiness(biz);
    } catch (err) {
      console.error("Business refresh error:", err);
    }
  }, [dbUser?.businessId]);

  const refreshCurrentUser = useCallback(async () => {
    await loadAccount(auth.currentUser);
  }, [loadAccount]);

  useEffect(() => {
    let active = true;
    const failInitialization = () => {
      if (!active) return;
      accountRequest.current += 1;
      setError(ACCOUNT_TIMEOUT_MESSAGE);
      setLoading(false);
    };
    const timer = setTimeout(failInitialization, ACCOUNT_LOAD_TIMEOUT_MS);
    const unsub = setupAuthListener((user) => {
      clearTimeout(timer);
      if (active) void loadAccount(user);
    });
    return () => { active = false; clearTimeout(timer); accountRequest.current += 1; unsub(); };
  }, [loadAccount]);

  // Firebase reload() mutates the same user object. Track verification separately
  // so the focus listeners are removed as soon as verification succeeds.
  const pendingVerification = !loading && firebaseUser && !firebaseUser.emailVerified ? firebaseUser : null;
  useEffect(() => {
    if (!pendingVerification) return;
    let checking = false;
    const refresh = () => {
      if (checking || document.visibilityState !== 'visible' || pendingVerification.emailVerified ||
          auth.currentUser !== pendingVerification) return;
      checking = true;
      void loadAccount(pendingVerification).finally(() => { checking = false; });
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [pendingVerification, loadAccount]);

  const logout = async () => {
    await signOut();
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        dbUser,
        business,
        loading,
        error,
        isAuthenticated: !!firebaseUser && !!dbUser,
        logout,
        refreshBusiness,
        refreshCurrentUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
