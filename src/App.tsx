import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import Placeholder from "./pages/Placeholder";
import Login from "./pages/Login";
import ProtectedRoute from "./components/ProtectedRoute";
import { MODULES } from "./modules";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route index element={<Navigate to="/dashboard" replace />} />

          {MODULES.map((m) => (
            <Route
              key={m.path}
              path={m.path}
              element={<Placeholder title={m.label} />}
            />
          ))}
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
