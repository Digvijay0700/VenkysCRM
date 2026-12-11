import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { MODULES } from "../modules";
import { useAuth } from "../context/AuthContext";

export default function Layout() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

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
        <div className="brand">Marketing CRM</div>
        <nav>
          {MODULES.map((m) => (
            <NavLink
              key={m.path}
              to={"/" + m.path}
              className={({ isActive }) => (isActive ? "on" : "")}
            >
              {m.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="main">
        <header className="topbar">
          <span>{user?.email ?? "CRM User"}</span>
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
