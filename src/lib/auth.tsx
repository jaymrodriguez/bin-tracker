import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
import type { Session } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { clearLocalPhotos, startPhotoSync } from '../photos/photos';
import { connector, powersync } from '../powersync/db';
import { env } from './env';
import { supabase } from './supabase';

GoogleSignin.configure({
  webClientId: env.googleWebClientId, // Supabase verifies tokens issued for the Web client
  iosClientId: env.googleIosClientId,
});

type AuthState = {
  session: Session | null;
  userId: string | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const connectedFor = useRef<string | null>(null);

  useEffect(() => {
    // getSession reads the stored session, so this works offline.
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;

  // Start syncing once per signed-in user.
  useEffect(() => {
    if (!userId || connectedFor.current === userId) return;
    connectedFor.current = userId;
    powersync.connect(connector).catch((e) => console.warn('PowerSync connect failed', e));
    // Uploads photos taken on this phone and downloads the household's other photos.
    startPhotoSync();
    // Join any household this email was invited to since the account was created.
    // Fails quietly offline; the sign-up trigger already handles first sign-in.
    supabase.rpc('accept_my_invites').then(({ error }) => {
      if (error) console.log('accept_my_invites skipped:', error.message);
    });
  }, [userId]);

  const signInWithGoogle = useCallback(async () => {
    await GoogleSignin.hasPlayServices();
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return; // user cancelled
    const idToken = response.data.idToken;
    if (!idToken) throw new Error('Google did not return an ID token.');
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    // Clears the local database so the next person starts clean.
    await clearLocalPhotos();
    await powersync.disconnectAndClear();
    connectedFor.current = null;
    try {
      await GoogleSignin.signOut();
    } catch {
      // Not signed in to Google on this device; nothing to do.
    }
    await supabase.auth.signOut({ scope: 'local' }); // works offline
  }, []);

  return (
    <AuthContext.Provider value={{ session, userId, loading, signInWithGoogle, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
