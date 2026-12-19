import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const ADMIN_MODULES = [
  { path: "/admin/dashboard", label: "Dashboard" },
  { path: "/admin/inventory", label: "Inventory" },
  { path: "/admin/customers", label: "Customers" },
  { path: "/admin/leads", label: "Leads" },
  { path: "/admin/follow-ups", label: "Follow-ups" },
  { path: "/admin/quotations", label: "Quotations" },
  { path: "/sales/quotations", label: "Sales Quotation Desk" },
  { path: "/admin/negotiations", label: "Negotiations" },
  { path: "/admin/payments", label: "Advance Payments" },
  { path: "/admin/reports", label: "Reports" },
  { path: "/admin/employees", label: "Employees" },
];

const EMPLOYEE_MODULES = [
  { path: "/employee/dashboard", label: "Dashboard" },
  { path: "/employee/leads", label: "Leads" },
  { path: "/employee/quotations", label: "Quotations" },
  { path: "/employee/follow-ups", label: "Follow-ups" },
  { path: "/employee/negotiations", label: "Negotiations" },
  { path: "/employee/payments", label: "Advance Payments" },
  { path: "/employee/inventory", label: "Inventory" },
  { path: "/employee/customers", label: "Customers" },
];

const SALES_MODULES = [
  { path: "/sales/quotations", label: "Quotation Pricing Desk" },
];

export default function Layout() {
  const { user, role, signOut } = useAuth();
  const navigate = useNavigate();

  const modules = role === "admin" ? ADMIN_MODULES : role === "sales" ? SALES_MODULES : EMPLOYEE_MODULES;

  async function handleLogout() {
    try {
      await signOut();
      navigate("/login", { replace: true });
    } catch (error) {
      console.error("Logout failed:", error);
      alert("Unable to log out. Please try again.");
    }
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">BALA INDUSTRIES</div>
        <div className="mute">{role === "admin" ? "Admin Panel" : role === "sales" ? "Sales Portal" : "Employee Portal"}</div>
        <nav>
          {modules.map((m) => (
            <NavLink
              key={m.path}
              to={m.path}
              className={({ isActive }) => (isActive ? "on" : "")}
            >
              {m.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="main">
        <header className="topbar">
          <span>{user?.email ?? "CRM User"} · {role}</span>
          <button type="button" onClick={handleLogout}>
            Logout
          </button>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
