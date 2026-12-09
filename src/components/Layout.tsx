import { NavLink, Outlet } from "react-router-dom";
import { MODULES } from "../modules";

export default function Layout() {
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Marketing CRM</div>
        <nav>
          {MODULES.map((m) => (
            <NavLink key={m.path} to={"/" + m.path} className={({ isActive }) => (isActive ? "on" : "")}>
              {m.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="main">
        <header className="topbar">{/* CRM-003: user name and logout go here */}</header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
