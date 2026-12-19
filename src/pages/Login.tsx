import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { getSupabase, supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

export default function Login() {
  const { user, loading } = useAuth();
  const client = supabase;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [setupComplete, setSetupComplete] = useState(false);
  const setupMode =
    new URLSearchParams(window.location.search).get("mode") === "set-password";

  if (loading) return <div className="auth-loading">Loading...</div>;
  if (user) return <Navigate to="/dashboard" replace />;
  if (!client) {
    return (
      <main className="auth-loading">
        <section className="auth-setup" role="alert">
          <h1>CRM setup required</h1>
          <p>Supabase is not configured, so sign-in is unavailable.</p>
          <p>
            Copy <code>.env.example</code> to <code>.env</code>, set{" "}
            <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>,
            then restart <code>npm run dev</code>.
          </p>
        </section>
      </main>
    );
  }

  async function handleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setMessage("");
    if (!client) {
      setError("Supabase configuration is missing.");
      return;
    }
    setSubmitting(true);

    try {
      const { error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) throw error;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to sign in. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSetPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setMessage("");

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);

    try {
      const { error } = await getSupabase().auth.updateUser({ password });

      if (error) throw error;

      setMessage("Password created successfully. Opening your CRM...");
      setSetupComplete(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to set password. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgotPassword() {
    setError("");
    setMessage("");

    if (!client) {
      setError("Supabase configuration is missing.");
      return;
    }

    if (!email.trim()) {
      setError("Enter your email address first.");
      return;
    }

    setSubmitting(true);

    try {
      const { error } = await client.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: `${window.location.origin}/login?mode=set-password`,
        }
      );

      if (error) throw error;

      setMessage("If the account exists, a password setup link has been sent.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to send password setup email."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const isSettingPassword = setupMode && !setupComplete;

  return (
    <main className="login-page">
      <section className="login-brand-panel">
        <div className="login-brand-content">
          <div className="login-logo">B</div>
          <p className="login-eyebrow">BALA INDUSTRIES</p>
          <h1>Marketing<br />Management CRM</h1>
          <p className="login-description">
            A central workspace for managing customer relationships,
            enquiries and business operations.
          </p>
          <div className="login-brand-line" />
          <p className="login-brand-footer">INTERNAL BUSINESS PLATFORM</p>
        </div>
      </section>

      <section className="login-form-panel">
        <div className="login-form-wrapper">
          <div className="login-mobile-brand">
            <div className="login-logo">B</div>
            <span>BALA INDUSTRIES</span>
          </div>

          <div className="login-heading">
            <span className="login-tag">
              {isSettingPassword ? "ACCOUNT SETUP" : "SECURE ACCESS"}
            </span>
            <h2>
              {isSettingPassword
                ? "Create your password"
                : "Welcome back"}
            </h2>
            <p>
              {isSettingPassword
                ? "Set a secure password to access the Bala Industries CRM."
                : "Sign in with your authorised company account."}
            </p>
          </div>

          {isSettingPassword && !user ? (
            <div className="login-form">
              <div className="login-error" role="alert">
                This password setup link is invalid or expired. Request a new
                password link from the login page.
              </div>
            </div>
          ) : (
            <form
              onSubmit={isSettingPassword ? handleSetPassword : handleLogin}
              className="login-form"
            >
              {!isSettingPassword && (
                <>
                  <label htmlFor="login-email">Email address</label>
                  <input
                    id="login-email"
                    type="email"
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="username"
                    required
                  />
                </>
              )}

              <div className="login-password-label">
                <label htmlFor="login-password">
                  {isSettingPassword ? "New password" : "Password"}
                </label>
                <button
                  type="button"
                  className="login-text-button"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>

              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                placeholder={
                  isSettingPassword ? "Create a password (8+ characters)" : "Enter your password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isSettingPassword ? "new-password" : "current-password"}
                minLength={isSettingPassword ? 8 : undefined}
                required
              />

              {isSettingPassword && (
                <>
                  <label htmlFor="confirm-password">Confirm new password</label>
                  <input
                    id="confirm-password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter password again"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={8}
                    required
                  />
                </>
              )}

              {!isSettingPassword && (
                <div className="login-forgot-row">
                  <button
                    type="button"
                    className="login-text-button"
                    onClick={handleForgotPassword}
                    disabled={submitting}
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              {error && <div className="login-error" role="alert">{error}</div>}
              {message && <div className="login-success" role="status">{message}</div>}

              <button
                type="submit"
                className="login-submit"
                disabled={submitting}
              >
                {submitting
                  ? "Please wait..."
                  : isSettingPassword
                    ? "Set password"
                    : "Sign in to CRM"}
                {!submitting && <span>→</span>}
              </button>
            </form>
          )}

          <div className="login-security-note">
            <span>🔒</span>
            Authorised Admin and Marketing Employees only.
          </div>

          <p className="login-copyright">
            © {new Date().getFullYear()} Bala Industries. All rights reserved.
          </p>
        </div>
      </section>
    </main>
  );
}
