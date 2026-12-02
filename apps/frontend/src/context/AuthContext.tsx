'use client';
import { getApiBase } from '@/lib/apiBase';

import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut as firebaseSignOut,
  onIdTokenChanged,
} from 'firebase/auth';
import { useLocale } from 'next-intl';
import type { OnboardingState } from '@/lib/onboarding';
import { auth, googleProvider, microsoftProvider } from '@/lib/firebase';

export type UserRole = 'FREE_USER' | 'PRO_USER' | 'ADMIN';

interface AuthContextType {
  user: User | null;
  role: UserRole;
  token: string | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithMicrosoft: () => Promise<void>;
  signInWithEmail: (email: string, pass: string) => Promise<void>;
  signUpWithEmail: (email: string, pass: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  logout: () => Promise<void>;
  /** Cuestionario de alta (perfil + términos); null mientras carga o sin sesión. */
  onboarding: OnboardingState | null;
  refreshOnboarding: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  role: 'FREE_USER',
  token: null,
  loading: true,
  signInWithGoogle: async () => {},
  signInWithMicrosoft: async () => {},
  signInWithEmail: async () => {},
  signUpWithEmail: async () => {},
  resetPassword: async () => {},
  resendVerification: async () => {},
  logout: async () => {},
  onboarding: null,
  refreshOnboarding: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole>('FREE_USER');
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [onboarding, setOnboarding] = useState<OnboardingState | null>(null);
  const locale = useLocale();

  const fetchOnboarding = async (idToken: string | null) => {
    if (!idToken) { setOnboarding(null); return; }
    try {
      const res = await fetch(`${getApiBase()}/auth/onboarding?locale=${locale === 'en' ? 'en' : 'es'}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      setOnboarding(res.ok ? ((await res.json()) as OnboardingState) : null);
    } catch (err) {
      console.error('Error fetching onboarding state:', err);
      setOnboarding(null);
    }
  };

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (currentUser) => {
      setLoading(true);
      if (currentUser) {
        setUser(currentUser);
        try {
          const tokenResult = await currentUser.getIdTokenResult(true);
          const currentToken = tokenResult.token;
          setToken(currentToken);
          let assignedRole = (tokenResult.claims.role as UserRole) || 'FREE_USER';

          // Sincronizar con el backend
          try {
            const apiBase = getApiBase();
            const res = await fetch(`${apiBase}/auth/sync`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${currentToken}`,
              },
            });
            if (res.ok) {
              const data = await res.json();
              if (data?.user?.role) {
                assignedRole = data.user.role as UserRole;
              }
            }
          } catch (syncErr) {
            console.error('Error syncing user with PostgreSQL backend:', syncErr);
          }

          setRole(assignedRole);
          await fetchOnboarding(currentToken);
        } catch (err) {
          console.error('Error fetching user ID token claims:', err);
          setRole('FREE_USER');
        }
      } else {
        setUser(null);
        setRole('FREE_USER');
        setToken(null);
        setOnboarding(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Las casillas vienen traducidas del backend: al cambiar de idioma se vuelven a pedir.
  useEffect(() => {
    if (token) fetchOnboarding(token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);


  const signInWithGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const signInWithMicrosoft = async () => {
    await signInWithPopup(auth, microsoftProvider);
  };

  const signInWithEmail = async (email: string, pass: string) => {
    await signInWithEmailAndPassword(auth, email, pass);
  };

  const signUpWithEmail = async (email: string, pass: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, pass);
    // Correo de verificación de Firebase (gratuito); no bloquea el alta si falla.
    try {
      auth.languageCode = locale;
      await sendEmailVerification(cred.user);
    } catch (err) {
      console.error('Error sending verification email:', err);
    }
  };

  const resetPassword = async (email: string) => {
    auth.languageCode = locale;
    await sendPasswordResetEmail(auth, email);
  };

  const resendVerification = async () => {
    if (!auth.currentUser) return;
    auth.languageCode = locale;
    await sendEmailVerification(auth.currentUser);
  };

  const refreshOnboarding = async () => {
    const t = auth.currentUser ? await auth.currentUser.getIdToken() : null;
    await fetchOnboarding(t);
  };

  const logout = async () => {
    await firebaseSignOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        token,
        loading,
        signInWithGoogle,
        signInWithMicrosoft,
        signInWithEmail,
        signUpWithEmail,
        resetPassword,
        resendVerification,
        logout,
        onboarding,
        refreshOnboarding,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

/** ¿Usuario administrador? Controles de operación (sync, run & seed, códigos internos). */
export const useIsAdmin = () => useContext(AuthContext).role === 'ADMIN';
