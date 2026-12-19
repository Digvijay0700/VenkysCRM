import { useCallback, useEffect, useState, type FormEvent } from "react";
import { getSupabase } from "../lib/supabase";

type Employee = {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  is_active: boolean;
  created_at: string;
};

export default function Employees() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [accountRole, setAccountRole] = useState<"employee" | "sales">("employee");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setError("");

    const { data, error: fetchError } = await getSupabase()
      .from("profiles")
      .select("id, email, full_name, role, is_active, created_at")
      .in("role", ["employee", "sales"])
      .order("created_at", { ascending: false });

    if (fetchError) {
      setError(fetchError.message);
    } else {
      setEmployees(data ?? []);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void loadEmployees();
  }, [loadEmployees]);

  async function performAction(payload: Record<string, string>) {
    setSaving(true);
    setMessage("");
    setError("");

    const { data, error: functionError } = await getSupabase().functions.invoke(
      "manage-employees",
      { body: payload }
    );

    if (functionError) {
      setError(functionError.message);
    } else if (data?.error) {
      setError(data.error);
    } else {
      setMessage(data?.message ?? "Operation completed.");
      await loadEmployees();
    }

    setSaving(false);
  }

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!fullName.trim() || !email.trim()) return;

    await performAction({
      action: "invite",
      full_name: fullName.trim(),
      email: email.trim().toLowerCase(),
      role: accountRole,
    });

    setFullName("");
    setEmail("");
    setAccountRole("employee");
  }

  async function toggleEmployee(employee: Employee) {
    const action = employee.is_active ? "deactivate" : "reactivate";

    if (
      employee.is_active &&
      !window.confirm(
        `Deactivate ${employee.full_name || employee.email}? They will lose CRM login access.`
      )
    ) {
      return;
    }

    await performAction({
      action,
      employee_id: employee.id,
    });
  }

  const activeCount = employees.filter((e) => e.is_active).length;

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ marginBottom: 28 }}>
        <p style={{ color: "#2563a6", fontWeight: 700, fontSize: 12 }}>
          BALA INDUSTRIES / ADMIN
        </p>
        <h1 style={{ margin: "8px 0" }}>Employee Management</h1>
        <p style={{ color: "#64748b" }}>
          Invite Marketing and Sales accounts and manage their CRM access.
        </p>
      </div>

      <div
        style={{
          display: "flex",
          gap: 16,
          flexWrap: "wrap",
          marginBottom: 24,
        }}
      >
        <div style={statStyle}>
          <span>Total Team Accounts</span>
          <strong>{employees.length}</strong>
        </div>
        <div style={statStyle}>
          <span>Active Team Members</span>
          <strong>{activeCount}</strong>
        </div>
        <div style={statStyle}>
          <span>Inactive Team Members</span>
          <strong>{employees.length - activeCount}</strong>
        </div>
      </div>

      <section style={panelStyle}>
        <h2 style={headingStyle}>Invite a Team Member</h2>
        <form
          onSubmit={handleInvite}
          style={{
            display: "flex",
            gap: 12,
            flexWrap: "wrap",
            alignItems: "end",
          }}
        >
          <label style={fieldStyle}>
            Full Name
            <input
              required
              maxLength={100}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Enter full name"
              style={inputStyle}
            />
          </label>

          <label style={fieldStyle}>
            Email Address
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="employee@example.com"
              style={inputStyle}
            />
          </label>

          <label style={fieldStyle}>
            Department access
            <select value={accountRole} onChange={(event) => setAccountRole(event.target.value as "employee" | "sales")} style={inputStyle}>
              <option value="employee">Marketing</option>
              <option value="sales">Sales</option>
            </select>
          </label>

          <button type="submit" disabled={saving} style={buttonStyle}>
            {saving ? "Please wait..." : "Send Invitation"}
          </button>
        </form>
        <p style={{ color: "#64748b", fontSize: 12, marginBottom: 0 }}>
          The team member will receive an invitation email with access to their department workspace.
        </p>
      </section>

      {message && (
        <p style={{ color: "#15803d", margin: "16px 0" }}>{message}</p>
      )}
      {error && (
        <p style={{ color: "#dc2626", margin: "16px 0" }}>{error}</p>
      )}

      <section style={panelStyle}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <h2 style={headingStyle}>Team Accounts</h2>
          <button
            type="button"
            onClick={() => void loadEmployees()}
            disabled={loading || saving}
            style={secondaryButtonStyle}
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <p style={{ color: "#64748b" }}>Loading employees...</p>
        ) : employees.length === 0 ? (
          <p style={{ color: "#64748b" }}>No employee accounts found.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {["Team member", "Email", "Department", "Status", "Joined", "Action"].map(
                    (heading) => (
                      <th key={heading} style={thStyle}>
                        {heading}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {employees.map((employee) => (
                  <tr key={employee.id}>
                    <td style={tdStyle}>
                      <strong>{employee.full_name || "Unnamed"}</strong>
                    </td>
                    <td style={tdStyle}>{employee.email}</td>
                    <td style={tdStyle}>{employee.role === "sales" ? "Sales" : "Marketing"}</td>
                    <td style={tdStyle}>
                      <span
                        style={{
                          color: employee.is_active ? "#15803d" : "#dc2626",
                          fontWeight: 600,
                        }}
                      >
                        {employee.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td style={tdStyle}>
                      {new Date(employee.created_at).toLocaleDateString(
                        "en-IN"
                      )}
                    </td>
                    <td style={tdStyle}>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void toggleEmployee(employee)}
                        style={
                          employee.is_active
                            ? deactivateButtonStyle
                            : buttonStyle
                        }
                      >
                        {employee.is_active ? "Deactivate" : "Reactivate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

const statStyle = {
  flex: "1 1 180px",
  padding: 20,
  background: "#ffffff",
  border: "1px solid #e2e8f0",
  borderRadius: 10,
  display: "flex",
  flexDirection: "column" as const,
  gap: 8,
  color: "#64748b",
};

const panelStyle = {
  background: "#ffffff",
  border: "1px solid #e2e8f0",
  borderRadius: 10,
  padding: 22,
  marginBottom: 22,
};

const headingStyle = {
  fontSize: 18,
  margin: "0 0 20px",
  color: "#173b63",
};

const fieldStyle = {
  display: "flex",
  flexDirection: "column" as const,
  gap: 7,
  flex: "1 1 220px",
  fontSize: 13,
  fontWeight: 600 as const,
  color: "#334155",
};

const inputStyle = {
  padding: "11px 12px",
  border: "1px solid #cbd5e1",
  borderRadius: 7,
  fontSize: 14,
  minWidth: 0,
};

const buttonStyle = {
  background: "#155a9c",
  color: "#ffffff",
  border: "none",
  borderRadius: 7,
  padding: "11px 18px",
  fontWeight: 600 as const,
  cursor: "pointer",
};

const secondaryButtonStyle = {
  background: "#eff6ff",
  color: "#155a9c",
  border: "1px solid #bfdbfe",
  borderRadius: 7,
  padding: "9px 14px",
  cursor: "pointer",
};

const deactivateButtonStyle = {
  background: "#fff1f2",
  color: "#be123c",
  border: "1px solid #fecdd3",
  borderRadius: 7,
  padding: "9px 12px",
  cursor: "pointer",
};

const thStyle = {
  textAlign: "left" as const,
  padding: "12px 10px",
  borderBottom: "1px solid #e2e8f0",
  color: "#64748b",
  fontSize: 12,
};

const tdStyle = {
  padding: "14px 10px",
  borderBottom: "1px solid #f1f5f9",
  fontSize: 13,
  color: "#334155",
};
