
import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import Placeholder from "./pages/Placeholder";
import AdminDashboard from "./pages/AdminDashboard";
import Enquiries from "./pages/Enquiries";
import FollowUps from "./pages/FollowUps";
import Quotations from "./pages/Quotations";
import Customers from "./pages/Customers";
import Employees from "./pages/Employees";
import Reports from "./pages/Reports";
import AdvancePayments from "./pages/AdvancePayments";
import Inventory from "./pages/Inventory";
import EmployeeDashboard from "./pages/EmployeeDashboard";
import Login from "./pages/Login";
import ProtectedRoute from "./components/ProtectedRoute";
import { useAuth } from "./context/AuthContext";
import SalesQuoteRequest from "./pages/SalesQuoteRequest";
import SalesQuotationDesk from "./pages/SalesQuotationDesk";
import PublicSalesQuote from "./pages/PublicSalesQuote";

const ADMIN_MODULES = [
  { path: "dashboard", label: "Admin Dashboard" },
  { path: "inventory", label: "Inventory" },
  { path: "customers", label: "Customers" },
  { path: "leads", label: "Enquiries" },
  { path: "follow-ups", label: "Follow-ups" },
  { path: "quotations", label: "Quotations" },
  { path: "payments", label: "Advance Payments" },
  { path: "reports", label: "Reports" },
  { path: "employees", label: "Employee Management" },
];

const EMPLOYEE_MODULES = [
  { path: "dashboard", label: "Employee Dashboard" },
  { path: "inventory", label: "Inventory" },
  { path: "customers", label: "Customers" },
  { path: "leads", label: "Enquiries" },
  { path: "follow-ups", label: "Follow-ups" },
  { path: "quotations", label: "Quotations" },
  { path: "payments", label: "Advance Payments" },
];

function HomeRedirect() {
  const { user, role, loading, isActive, mustChangePassword, invitationStatus } = useAuth();

  if (loading || (user && isActive === null)) {
    return <div className="auth-loading">Loading CRM...</div>;
  }
  if (!user) return <Navigate to="/login" replace />;
  if (mustChangePassword || invitationStatus === "pending") {
    return <Navigate to="/login?mode=first-login" replace />;
  }
  if (role === "admin") return <Navigate to="/admin/dashboard" replace />;
  if (role === "employee") return <Navigate to="/employee/dashboard" replace />;
  if (role === "sales") return <Navigate to="/sales/quotations" replace />;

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
      <Route path="/sales-quote/:token" element={<PublicSalesQuote />} />

      <Route element={<ProtectedRoute allowedRoles={["admin"]} />}>
        <Route path="/admin" element={<Layout />}>
          <Route path="quotations/new" element={<SalesQuoteRequest />} />
          <Route index element={<Navigate to="dashboard" replace />} />
          {ADMIN_MODULES.map((module) => (
            <Route
              key={module.path}
              path={module.path}
              element={
                module.path === "dashboard" ? (
                  <AdminDashboard />
                ) : module.path === "inventory" ? (
                  <Inventory />
                ) : module.path === "customers" ? (
                  <Customers />
                ) : module.path === "leads" ? (
                  <Enquiries />
                ) : module.path === "follow-ups" ? (
                  <FollowUps />
                ) : module.path === "quotations" ? (
                  <Quotations />
                ) : module.path === "employees" ? (
                  <Employees />
                ) : module.path === "reports" ? (
                  <Reports />
                ) : module.path === "payments" ? (
                  <AdvancePayments />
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
          <Route path="quotations/new" element={<SalesQuoteRequest />} />
          <Route index element={<Navigate to="dashboard" replace />} />
          {EMPLOYEE_MODULES.map((module) => (
            <Route
              key={module.path}
              path={module.path}
              element={
                module.path === "dashboard" ? (
                  <EmployeeDashboard />
                ) : module.path === "inventory" ? (
                  <Inventory />
                ) : module.path === "customers" ? (
                  <Customers />
                ) : module.path === "leads" ? (
                  <Enquiries />
                ) : module.path === "follow-ups" ? (
                  <FollowUps />
                ) : module.path === "quotations" ? (
                  <Quotations />
                ) : module.path === "payments" ? (
                  <AdvancePayments />
                ) : (
                  <Placeholder title={module.label} />
                )
              }
            />
          ))}
        </Route>
      </Route>

      <Route element={<ProtectedRoute allowedRoles={["admin", "sales"]} />}>
        <Route path="/sales" element={<Layout />}>
          <Route index element={<Navigate to="quotations" replace />} />
          <Route path="quotations" element={<SalesQuotationDesk />} />
        </Route>
      </Route>

      <Route path="/" element={<HomeRedirect />} />
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
