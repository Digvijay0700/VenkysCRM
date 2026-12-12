import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

export default function Login() {
  const { user, loading } = useAuth();
  const client = supabase;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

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
          redirectTo: `${window.location.origin}/login`,
        }
      );

      if (error) throw error;
      setMessage("Password reset instructions have been sent if the account exists.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to send reset email."
      );
    } finally {
      setSubmitting(false);
    }
  }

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
            <span className="login-tag">SECURE ACCESS</span>
            <h2>Welcome back</h2>
            <p>Sign in with your authorised company account.</p>
          </div>

          <form onSubmit={handleLogin} className="login-form">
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

            <div className="login-password-label">
              <label htmlFor="login-password">Password</label>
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
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />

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

            {error && <div className="login-error" role="alert">{error}</div>}
            {message && <div className="login-success" role="status">{message}</div>}

            <button
              type="submit"
              className="login-submit"
              disabled={submitting}
            >
              {submitting ? "Signing in..." : "Sign in to CRM"}
              {!submitting && <span>→</span>}
            </button>
          </form>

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
