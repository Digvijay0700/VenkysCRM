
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
  mustChangePassword: boolean;
  invitationStatus: "pending" | "active" | null;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [isActive, setIsActive] = useState<boolean | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [invitationStatus, setInvitationStatus] = useState<"pending" | "active" | null>(null);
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
        setMustChangePassword(false);
        setInvitationStatus(null);
        setRoleLoading(false);
        return;
      }

      const client = supabase;
      if (!client) {
        setRole(null);
        setIsActive(null);
        setMustChangePassword(false);
        setInvitationStatus(null);
        setRoleLoading(false);
        return;
      }

      setRoleLoading(true);

      const profileResult = await client
        .from("profiles")
        .select("role, is_active, must_change_password, invitation_status")
        .eq("id", user.id)
        .single();

      let data = profileResult.data;
      let error = profileResult.error;
      if (error?.message.includes("invitation_status")) {
        const profileWithPasswordFlag = await client
          .from("profiles")
          .select("role, is_active, must_change_password")
          .eq("id", user.id)
          .single();

        data = profileWithPasswordFlag.data;
        error = profileWithPasswordFlag.error;
      }
      if (error?.message.includes("must_change_password")) {
        // Keep existing accounts usable while the onboarding migration is
        // waiting to be applied to the connected Supabase project.
        const legacyProfileResult = await client
          .from("profiles")
          .select("role, is_active")
          .eq("id", user.id)
          .single();

        data = legacyProfileResult.data;
        error = legacyProfileResult.error;
      }

      if (!active) return;

      if (error) {
        console.error("Unable to load CRM profile:", error.message);
        setRole(null);
        setIsActive(false);
        setMustChangePassword(false);
        setInvitationStatus(null);
      } else {
        const roleValue =
          data.role === "admin" || data.role === "employee" || data.role === "sales"
            ? data.role
            : null;
        const mustChange = data.must_change_password === true;
        let nextInvitationStatus: "pending" | "active" =
          data.invitation_status === "pending" || mustChange ? "pending" : "active";

        if (
          nextInvitationStatus === "pending" &&
          !mustChange &&
          data.is_active === true
        ) {
          const { data: activation, error: activationError } =
            await client.functions.invoke("manage-employees", {
              body: { action: "complete-invitation" },
            });

          if (activationError || activation?.error) {
            console.error(
              "Unable to complete employee invitation:",
              activation?.error ?? activationError?.message
            );
            await client.auth.signOut();
            if (!active) return;
            setUser(null);
            setSession(null);
            setRole(null);
            setIsActive(false);
            setMustChangePassword(false);
            setInvitationStatus("pending");
            setRoleLoading(false);
            return;
          }
          nextInvitationStatus = "active";
        }

        setRole(
          roleValue
        );
        setIsActive(data.is_active === true);
        setMustChangePassword(mustChange);
        setInvitationStatus(nextInvitationStatus);

        if (data.is_active !== true) {
          await client.auth.signOut();
          if (!active) return;
          setUser(null);
          setSession(null);
          setRole(null);
          setIsActive(false);
          setInvitationStatus(null);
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
        mustChangePassword,
        invitationStatus,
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
