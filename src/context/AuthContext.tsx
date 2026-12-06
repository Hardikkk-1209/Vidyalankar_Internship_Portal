import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

interface AuthState {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}
const Ctx = createContext<AuthState>({ session: null, user: null, profile: null, loading: true, async refreshProfile() {}, async signOut() {} });

async function loadProfile(uid: string): Promise<Profile | null> {
  // The profile row is created by a database trigger; right after sign-up it can take a moment to be visible.
  for (let i = 0; i < 4; i++) {
    const { data } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
    if (data) return data as Profile;
    await new Promise((r) => setTimeout(r, 350 * (i + 1)));
  }
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const qc = useQueryClient();

  const uid = session?.user.id;

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => { if (alive) { setSession(data.session); if (!data.session) setLoading(false); } });
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, s) => {
      setSession(s);
      if (!s) { setProfile(null); setLoading(false); qc.clear(); }
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [qc]);

  useEffect(() => {
    if (!uid) return;
    qc.clear(); // never show one user's cached data to the next user on a shared browser
    let alive = true;
    setLoading(true);
    loadProfile(uid).then(async (p) => {
      if (!alive) return;
      if (!p) {
        // No profile: make sure the session itself is valid. A stale or rejected token is cleared so the user lands on the login page instead of a dead end.
        const { error } = await supabase.auth.getUser();
        if (error && alive) { await supabase.auth.signOut(); return; }
      }
      if (alive) { setProfile(p); setLoading(false); }
    });
    return () => { alive = false; };
  }, [uid, qc]);

  const refreshProfile = useCallback(async () => {
    if (uid) setProfile(await loadProfile(uid));
  }, [uid]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
  }, []);

  const value = useMemo(() => ({ session, user: session?.user ?? null, profile, loading, refreshProfile, signOut }), [session, profile, loading, refreshProfile, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
