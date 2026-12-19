import { useCallback, useEffect, useState, type FormEvent } from "react";
import { getSupabase } from "../lib/supabase";

type Employee = {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  is_active: boolean;
  invitation_status: "pending" | "active";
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
  const [employeeToDelete, setEmployeeToDelete] = useState<Employee | null>(null);

  const loadEmployees = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError("");

    const client = getSupabase();
    const initialResult = await client
      .from("profiles")
      .select("id, email, full_name, role, is_active, invitation_status, created_at")
      .in("role", ["employee", "sales"])
      .order("created_at", { ascending: false });
    let data = initialResult.data as Employee[] | null;
    let fetchError = initialResult.error;

    if (fetchError?.message.includes("invitation_status")) {
      const profileWithPasswordFlag = await client
        .from("profiles")
        .select("id, email, full_name, role, is_active, must_change_password, created_at")
        .in("role", ["employee", "sales"])
        .order("created_at", { ascending: false });

      data = profileWithPasswordFlag.data?.map((employee) => ({
        ...employee,
        invitation_status: employee.must_change_password
          ? "pending" as const
          : "active" as const,
      })) ?? null;
      data = data as Employee[] | null;
      fetchError = profileWithPasswordFlag.error;

      if (fetchError?.message.includes("must_change_password")) {
        const legacyResult = await client
          .from("profiles")
          .select("id, email, full_name, role, is_active, created_at")
          .in("role", ["employee", "sales"])
          .order("created_at", { ascending: false });

        data = legacyResult.data?.map((employee) => ({
          ...employee,
          invitation_status: "active" as const,
        })) ?? null;
        data = data as Employee[] | null;
        fetchError = legacyResult.error;
      }
    }

    if (fetchError) {
      setError(fetchError.message);
    } else {
      setEmployees(data ?? []);
    }

    if (showLoading) setLoading(false);
  }, []);

  useEffect(() => {
    void loadEmployees();
  }, [loadEmployees]);

  useEffect(() => {
    const refreshTimer = window.setInterval(() => {
      void loadEmployees(false);
    }, 15000);

    return () => window.clearInterval(refreshTimer);
  }, [loadEmployees]);

  async function performAction(payload: Record<string, string>): Promise<boolean> {
    setSaving(true);
    setMessage("");
    setError("");

    const { data, error: functionError } = await getSupabase().functions.invoke(
      "manage-employees",
      { body: payload }
    );

    if (functionError) {
      let detail = functionError.message;
      if (functionError.context instanceof Response) {
        const responseBody = await functionError.context.clone().json().catch(() => null);
        if (typeof responseBody?.error === "string") detail = responseBody.error;
      }
      setError(detail);
      setSaving(false);
      return false;
    } else if (data?.error) {
      setError(data.error);
      setSaving(false);
      return false;
    } else {
      setMessage(data?.message ?? "Operation completed.");
      await loadEmployees();
    }

    setSaving(false);
    return true;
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
    await performAction({
      action: "reactivate",
      employee_id: employee.id,
    });
  }

  async function deleteEmployee(employee: Employee) {
    const deleted = await performAction({
      action: "delete",
      employee_id: employee.id,
    });
    if (deleted) setEmployeeToDelete(null);
  }

  const activeCount = employees.filter(
    (employee) => employee.is_active && employee.invitation_status === "active"
  ).length;
  const pendingCount = employees.filter(
    (employee) => employee.is_active && employee.invitation_status === "pending"
  ).length;
  const inactiveCount = employees.filter((employee) => !employee.is_active).length;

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
          <span>Invitations in Progress</span>
          <strong>{pendingCount}</strong>
        </div>
        <div style={statStyle}>
          <span>Inactive Team Members</span>
          <strong>{inactiveCount}</strong>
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
          The invitation email includes the common temporary password. The team member must enter it and create a new password before they can access the CRM.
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
                          color: !employee.is_active
                            ? "#dc2626"
                            : employee.invitation_status === "pending"
                              ? "#b45309"
                              : "#15803d",
                          fontWeight: 600,
                        }}
                      >
                        {!employee.is_active
                          ? "Inactive"
                          : employee.invitation_status === "pending"
                            ? "In progress"
                            : "Active"}
                      </span>
                    </td>
                    <td style={tdStyle}>
                      {new Date(employee.created_at).toLocaleDateString(
                        "en-IN"
                      )}
                    </td>
                    <td style={tdStyle}>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        {!employee.is_active && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void toggleEmployee(employee)}
                            style={buttonStyle}
                          >
                            Reactivate
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setEmployeeToDelete(employee)}
                          style={deactivateButtonStyle}
                        >
                          Delete Permanently
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {employeeToDelete && (
        <div style={dialogOverlayStyle}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-employee-title"
            style={dialogStyle}
          >
            <h2 id="delete-employee-title" style={{ marginTop: 0 }}>
              Permanently delete team member?
            </h2>
            <p>
              Delete <strong>{employeeToDelete.full_name || employeeToDelete.email}</strong> and remove their CRM login permanently?
            </p>
            <p style={{ color: "#64748b", fontSize: 13 }}>
              Their leads, customer records, quotations, payment history, and audit history will stay in the CRM. Records assigned to them and employee ownership details will transfer to your Admin account.
            </p>
            {error && <p role="alert" style={{ color: "#dc2626", fontSize: 13 }}>{error}</p>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 22 }}>
              <button
                type="button"
                disabled={saving}
                onClick={() => setEmployeeToDelete(null)}
                style={secondaryButtonStyle}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void deleteEmployee(employeeToDelete)}
                style={deactivateButtonStyle}
              >
                {saving ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </section>
        </div>
      )}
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

const dialogOverlayStyle = {
  position: "fixed" as const,
  inset: 0,
  zIndex: 1000,
  background: "rgba(15, 23, 42, 0.55)",
  display: "grid",
  placeItems: "center",
  padding: 20,
};

const dialogStyle = {
  width: "min(100%, 480px)",
  background: "#ffffff",
  borderRadius: 12,
  padding: 24,
  boxShadow: "0 20px 50px rgba(15, 23, 42, 0.25)",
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
