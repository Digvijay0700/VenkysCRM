import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import Placeholder from "./pages/Placeholder";
import { MODULES } from "./modules";

export default function App() {
  return (
    <Routes>
      {/* CRM-003: add /login here and wrap the Layout route in a ProtectedRoute */}
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        {MODULES.map((m) => (
          <Route key={m.path} path={m.path} element={<Placeholder title={m.label} />} />
        ))}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
