
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

export type UserRole = "admin" | "employee" | "sales";

type AuthContextType = {
  user: User | null;
  session: Session | null;
  role: UserRole | null;
  loading: boolean;
  isActive: boolean | null;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [isActive, setIsActive] = useState<boolean | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [roleLoading, setRoleLoading] = useState(false);

  useEffect(() => {
    const client = supabase;
    if (!client) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    client.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) console.error("Session error:", error.message);

      setSession(data.session);
      setUser(data.session?.user ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setUser(newSession?.user ?? null);
      setAuthLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      if (!user) {
        setRole(null);
        setIsActive(null);
        setRoleLoading(false);
        return;
      }

      const client = supabase;
      if (!client) {
        setRole(null);
        setIsActive(null);
        setRoleLoading(false);
        return;
      }

      setRoleLoading(true);

      const { data, error } = await client
        .from("profiles")
        .select("role, is_active")
        .eq("id", user.id)
        .single();

      if (!active) return;

      if (error) {
        console.error("Unable to load CRM profile:", error.message);
        setRole(null);
        setIsActive(false);
      } else {
        setRole(
          data.role === "admin" || data.role === "employee" || data.role === "sales"
            ? data.role
            : null
        );
        setIsActive(data.is_active === true);

        if (data.is_active !== true) {
          await client.auth.signOut();
          if (!active) return;
          setUser(null);
          setSession(null);
          setRole(null);
          setIsActive(false);
        }
      }

      setRoleLoading(false);
    }

    loadProfile();

    return () => {
      active = false;
    };
  }, [user?.id]);

  async function signOut() {
    if (!supabase) throw new Error("Supabase configuration is missing.");
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        role,
        loading: authLoading || roleLoading,
        isActive,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
