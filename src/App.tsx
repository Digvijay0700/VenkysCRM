
import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import Placeholder from "./pages/Placeholder";
import AdminDashboard from "./pages/AdminDashboard";
import Enquiries from "./pages/Enquiries";
import FollowUps from "./pages/FollowUps";
import Quotations from "./pages/Quotations";
import Negotiations from "./pages/Negotiations";
import Customers from "./pages/Customers";
import Employees from "./pages/Employees";
import EmployeeDashboard from "./pages/EmployeeDashboard";
import Login from "./pages/Login";
import ProtectedRoute from "./components/ProtectedRoute";
import { useAuth } from "./context/AuthContext";

const ADMIN_MODULES = [
  { path: "dashboard", label: "Admin Dashboard" },
  { path: "customers", label: "Customers" },
  { path: "leads", label: "Enquiries" },
  { path: "follow-ups", label: "Follow-ups" },
  { path: "quotations", label: "Quotations" },
  { path: "negotiations", label: "Negotiations" },
  { path: "emails", label: "Emails" },
  { path: "payments", label: "Payments" },
  { path: "orders", label: "Hold & Handover" },
  { path: "reports", label: "Reports" },
  { path: "employees", label: "Employee Management" },
];

const EMPLOYEE_MODULES = [
  { path: "dashboard", label: "Employee Dashboard" },
  { path: "customers", label: "Customers" },
  { path: "leads", label: "Enquiries" },
  { path: "follow-ups", label: "Follow-ups" },
  { path: "quotations", label: "Quotations" },
  { path: "negotiations", label: "Negotiations" },
];

function HomeRedirect() {
  const { user, role, loading } = useAuth();

  if (loading) return <div className="auth-loading">Loading CRM...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (role === "admin") return <Navigate to="/admin/dashboard" replace />;
  if (role === "employee") return <Navigate to="/employee/dashboard" replace />;

  return (
    <div className="auth-loading">
      Unable to verify your role. Contact Admin.
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route element={<ProtectedRoute allowedRoles={["admin"]} />}>
        <Route path="/admin" element={<Layout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          {ADMIN_MODULES.map((module) => (
            <Route
              key={module.path}
              path={module.path}
              element={
                module.path === "dashboard" ? (
                  <AdminDashboard />
                ) : module.path === "customers" ? (
                  <Customers />
                ) : module.path === "leads" ? (
                  <Enquiries />
                ) : module.path === "follow-ups" ? (
                  <FollowUps />
                ) : module.path === "quotations" ? (
                  <Quotations />
                ) : module.path === "negotiations" ? (
                  <Negotiations />
                ) : module.path === "employees" ? (
                  <Employees />
                ) : (
                  <Placeholder title={module.label} />
                )
              }
            />
          ))}
        </Route>
      </Route>

      <Route element={<ProtectedRoute allowedRoles={["employee"]} />}>
        <Route path="/employee" element={<Layout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          {EMPLOYEE_MODULES.map((module) => (
            <Route
              key={module.path}
              path={module.path}
              element={
                module.path === "dashboard" ? (
                  <EmployeeDashboard />
                ) : module.path === "customers" ? (
                  <Customers />
                ) : module.path === "leads" ? (
                  <Enquiries />
                ) : module.path === "follow-ups" ? (
                  <FollowUps />
                ) : module.path === "quotations" ? (
                  <Quotations />
                ) : module.path === "negotiations" ? (
                  <Negotiations />
                ) : (
                  <Placeholder title={module.label} />
                )
              }
            />
          ))}
        </Route>
      </Route>

      <Route path="/" element={<HomeRedirect />} />
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
