
import { Navigate, Outlet } from "react-router-dom";
import { useAuth, type UserRole } from "../context/AuthContext";

export default function ProtectedRoute({
  allowedRoles,
}: {
  allowedRoles?: UserRole[];
}) {
  const { user, role, loading, isActive } = useAuth();

  if (loading) {
    return <div className="auth-loading">Loading CRM...</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (isActive !== true) {
    return <Navigate to="/login" replace />;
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
