import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

type Enquiry = {
  id: string;
  status: string;
  assigned_to: string;
  created_at: string;
};

type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
  is_active: boolean;
};

type FollowUp = {
  id: string;
  employee_id: string;
  scheduled_date: string;
  is_completed: boolean;
};

type Quotation = {
  id: string;
  status: string;
};

type AdvancePayment = {
  id: string;
  amount: number;
  payment_date: string;
};

export default function Reports() {
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [employees, setEmployees] = useState<Profile[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [customerCount, setCustomerCount] = useState(0);
  const [advancePayments, setAdvancePayments] = useState<AdvancePayment[]>([]);
  const [negotiationCount, setNegotiationCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError("");

    const [e, p, f, q, c, payments, negotiations] = await Promise.all([
      supabase.from("enquiries").select("id, status, assigned_to, created_at"),
      supabase.from("profiles").select("id, full_name, email, is_active").eq("role", "employee"),
      supabase.from("follow_ups").select("id, employee_id, scheduled_date, is_completed"),
      supabase.from("quotation_requests").select("id, status"),
      supabase.from("customers").select("id", { count: "exact", head: true }),
      supabase.rpc("admin_list_advance_payments", { p_enquiry_id: null }),
      supabase.from("negotiations").select("id", { count: "exact", head: true }),
    ]);

    const failure = e.error || p.error || f.error || q.error || c.error ||
      payments.error || negotiations.error;
    if (failure) {
      setError(failure.message);
    } else {
      setEnquiries((e.data ?? []) as Enquiry[]);
      setEmployees((p.data ?? []) as Profile[]);
      setFollowUps((f.data ?? []) as FollowUp[]);
      setQuotations((q.data ?? []) as Quotation[]);
      setCustomerCount(c.count ?? 0);
      setAdvancePayments((payments.data ?? []) as AdvancePayment[]);
      setNegotiationCount(negotiations.count ?? 0);
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadReports(); }, [loadReports]);

  const today = new Date().toISOString().slice(0, 10);
  const won = enquiries.filter(x => x.status === "Won").length;
  const lost = enquiries.filter(x => x.status === "Lost").length;
  const active = enquiries.length - won - lost;
  const overdue = followUps.filter(x => !x.is_completed && x.scheduled_date < today);
  const pendingFollowUps = followUps.filter(x => !x.is_completed);
  const completedFollowUps = followUps.filter(x => x.is_completed);
  const statusCounts = enquiries.reduce<Record<string, number>>((acc, item) => {
    acc[item.status] = (acc[item.status] || 0) + 1;
    return acc;
  }, {});

  const employeeRows = employees.map(employee => {
    const assigned = enquiries.filter(x => x.assigned_to === employee.id);
    const employeeFollowUps = followUps.filter(x => x.employee_id === employee.id);
    return {
      id: employee.id,
      name: employee.full_name || employee.email || "Employee",
      active: employee.is_active,
      total: assigned.length,
      won: assigned.filter(x => x.status === "Won").length,
      lost: assigned.filter(x => x.status === "Lost").length,
      pending: employeeFollowUps.filter(x => !x.is_completed).length,
      completed: employeeFollowUps.filter(x => x.is_completed).length,
    };
  }).sort((a, b) => b.total - a.total);

  const metric = (label: string, value: number, note: string) => (
    <div className="dashboard-stat" key={label}>
      <p>{label}</p><h2>{value}</h2><span>{note}</span>
    </div>
  );

  return (
    <div className="admin-dashboard">
      <div className="dashboard-heading">
        <div>
          <p className="dashboard-eyebrow">BALA INDUSTRIES / ADMIN</p>
          <h1>Marketing Reports</h1>
          <p className="mute">Read-only department performance and workflow reports.</p>
        </div>
        <button onClick={loadReports} disabled={loading}>Refresh Reports</button>
      </div>

      {error && <p className="enquiry-error">{error}</p>}
      {loading ? <div className="card">Loading reports...</div> : <>
        <div className="dashboard-stats">
          {metric("Total Customers", customerCount, "Customer records")}
          {metric("Total Enquiries", enquiries.length, "All assigned enquiries")}
          {metric("Active Enquiries", active, "Not Won or Lost")}
          {metric("Won Enquiries", won, "Advance received")}
          {metric("Lost Enquiries", lost, "Closed lost")}
          {metric("Overdue Follow-ups", overdue.length, "Past due date")}
          {metric("Negotiation Records", negotiationCount, "Recorded discussions")}
          {metric("Advance Payments", advancePayments.length, "Recorded transactions")}
        </div>

        <section className="dashboard-panel">
          <div className="dashboard-panel-heading"><h2>Enquiry Pipeline Breakdown</h2></div>
          {Object.keys(statusCounts).length === 0 ? <p className="mute">No enquiry data.</p> :
            <div className="dashboard-quick-links">
              {Object.entries(statusCounts).sort((a, b) => b[1] - a[1]).map(([status, count]) => (
                <div className="dashboard-quick-link" key={status}>
                  <div><h3>{status}</h3></div><strong>{count}</strong>
                </div>
              ))}
            </div>}
        </section>

        <section className="dashboard-panel">
          <div className="dashboard-panel-heading"><h2>Employee Performance</h2></div>
          {employeeRows.length === 0 ? <p className="mute">No employee records.</p> :
            <div className="enquiry-table-wrap">
              <table className="enquiry-table">
                <thead><tr>
                  <th>Employee</th><th>Account</th><th>Assigned</th>
                  <th>Won</th><th>Lost</th><th>Pending Follow-ups</th><th>Completed Follow-ups</th>
                </tr></thead>
                <tbody>{employeeRows.map(row => (
                  <tr key={row.id}>
                    <td><strong>{row.name}</strong></td>
                    <td>{row.active ? "Active" : "Inactive"}</td>
                    <td>{row.total}</td><td>{row.won}</td><td>{row.lost}</td>
                    <td>{row.pending}</td><td>{row.completed}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>}
        </section>

        <section className="dashboard-panel">
          <div className="dashboard-panel-heading"><h2>Follow-up Summary</h2></div>
          <div className="dashboard-quick-links">
            <div className="dashboard-quick-link"><div><h3>Pending Follow-ups</h3></div><strong>{pendingFollowUps.length}</strong></div>
            <div className="dashboard-quick-link"><div><h3>Completed Follow-ups</h3></div><strong>{completedFollowUps.length}</strong></div>
            <div className="dashboard-quick-link"><div><h3>Overdue Follow-ups</h3></div><strong>{overdue.length}</strong></div>
          </div>
        </section>

        <section className="dashboard-panel">
          <div className="dashboard-panel-heading"><h2>Advance Payment Summary</h2></div>
          <div className="dashboard-quick-links">
            <div className="dashboard-quick-link">
              <div><h3>Recorded Transactions</h3></div>
              <strong>{advancePayments.length}</strong>
            </div>
            <div className="dashboard-quick-link">
              <div><h3>Total Advance Amount</h3></div>
              <strong>{new Intl.NumberFormat("en-IN", {
                style: "currency", currency: "INR", maximumFractionDigits: 2,
              }).format(advancePayments.reduce((sum, item) => sum + Number(item.amount), 0))}</strong>
            </div>
          </div>
          <p className="mute">Advance totals reflect records entered in Marketing CRM, not Sales reconciliation.</p>
        </section>

        <section className="dashboard-panel">
          <div className="dashboard-panel-heading"><h2>Sales Quotation Coordination</h2></div>
          {quotations.length === 0 ? <p className="mute">No quotation requests recorded.</p> :
            <div className="dashboard-quick-links">
              {Object.entries(quotations.reduce<Record<string, number>>((acc, item) => {
                acc[item.status] = (acc[item.status] || 0) + 1;
                return acc;
              }, {})).map(([status, count]) => (
                <div className="dashboard-quick-link" key={status}>
                  <div><h3>{status}</h3></div><strong>{count}</strong>
                </div>
              ))}
            </div>}
          <p className="mute">This report tracks Marketing's quotation coordination only. Sales pricing and order records remain in the Sales system.</p>
        </section>
      </>}
    </div>
  );
}
