
import { Navigate, Outlet } from "react-router-dom";
import { useAuth, type UserRole } from "../context/AuthContext";

export default function ProtectedRoute({
  allowedRoles,
}: {
  allowedRoles?: UserRole[];
}) {
  const { user, role, loading, isActive, mustChangePassword, invitationStatus } = useAuth();

  // Session restoration can finish just before the profile-loading effect starts.
  // Wait for that profile state so a browser refresh does not send valid users
  // through Login and its dashboard redirect.
  if (loading || (user && isActive === null)) {
    return <div className="auth-loading">Loading CRM...</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (isActive !== true) {
    return <Navigate to="/login" replace />;
  }

  if (mustChangePassword || invitationStatus === "pending") {
    return <Navigate to="/login?mode=first-login" replace />;
  }

  if (!role) {
    return (
      <div className="auth-loading">
        Unable to verify your CRM role. Contact Admin.
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return (
      <Navigate
        to={role === "admin" ? "/admin/dashboard" : role === "sales" ? "/sales/quotations" : "/employee/dashboard"}
        replace
      />
    );
  }

  return <Outlet />;
}
