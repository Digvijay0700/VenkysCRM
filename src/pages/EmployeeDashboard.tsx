import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

type Enquiry = {
  id: string;
  customer_name: string;
  company_name: string | null;
  product: string | null;
  status: string;
  created_at: string;
};

type FollowUp = {
  id: string;
  enquiry_id: string;
  scheduled_date: string;
  is_completed: boolean;
};

export default function EmployeeDashboard() {
  const { user } = useAuth();
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [wonThisMonth, setWonThisMonth] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;

    async function loadDashboard() {
      setLoading(true);
      setError("");

      const today = new Date().toISOString().slice(0, 10);
      const monthStart = `${today.slice(0, 7)}-01`;

      const { data: enquiryData, error: enquiryError } = await supabase
        .from("enquiries")
        .select("id, customer_name, company_name, product, status, created_at")
        .eq("assigned_to", user!.id)
        .order("created_at", { ascending: false });

      if (enquiryError) {
        setError(enquiryError.message);
        setLoading(false);
        return;
      }

      const assignedEnquiries = (enquiryData ?? []) as Enquiry[];
      setEnquiries(assignedEnquiries);

      const enquiryIds = assignedEnquiries.map((item) => item.id);

      if (enquiryIds.length > 0) {
        const [followUpResult, paymentResult] = await Promise.all([
          supabase
            .from("follow_ups")
            .select("id, enquiry_id, scheduled_date, is_completed")
            .eq("employee_id", user!.id)
            .in("enquiry_id", enquiryIds),

          supabase
            .from("advance_payments")
            .select("enquiry_id")
            .in(
              "enquiry_id",
              assignedEnquiries
                .filter((item) => item.status === "Won")
                .map((item) => item.id)
            )
            .gte("payment_date", monthStart)
            .lte("payment_date", today),
        ]);

        if (followUpResult.error) {
          setError(followUpResult.error.message);
        } else {
          setFollowUps((followUpResult.data ?? []) as FollowUp[]);
        }

        if (paymentResult.error) {
          setError(paymentResult.error.message);
        } else {
          setWonThisMonth(
            new Set((paymentResult.data ?? []).map((item) => item.enquiry_id)).size
          );
        }
      } else {
        setFollowUps([]);
        setWonThisMonth(0);
      }

      setLoading(false);
    }

    loadDashboard();
  }, [user]);

  const today = new Date().toISOString().slice(0, 10);

  const activeEnquiries = enquiries.filter(
    (item) => !["Won", "Lost"].includes(item.status)
  ).length;

  const todayFollowUps = followUps.filter(
    (item) => item.scheduled_date === today && !item.is_completed
  ).length;

  const overdueFollowUps = followUps.filter(
    (item) => item.scheduled_date < today && !item.is_completed
  ).length;

  const waitingForSales = enquiries.filter(
    (item) => item.status === "Waiting for Sales Quotation"
  ).length;

  const stats = [
    { label: "My Active Enquiries", value: activeEnquiries, color: "#2563eb" },
    { label: "Today's Follow-ups", value: todayFollowUps, color: "#0891b2" },
    { label: "Overdue Follow-ups", value: overdueFollowUps, color: "#dc2626" },
    { label: "Waiting for Sales", value: waitingForSales, color: "#7c3aed" },
    { label: "Won This Month", value: wonThisMonth, color: "#059669" },
  ];

  return (
    <div className="employee-dashboard">
      <div className="dashboard-heading">
        <div>
          <p className="dashboard-eyebrow">MARKETING WORKSPACE</p>
          <h1>Employee Dashboard</h1>
          <p className="mute">Your enquiries, follow-ups and performance.</p>
        </div>
        <Link to="/employee/leads" className="dashboard-primary-button">
          + Add Enquiry
        </Link>
      </div>

      {error && <div className="enquiry-error">{error}</div>}

      {loading ? (
        <div className="card">Loading your dashboard...</div>
      ) : (
        <>
          <div className="employee-stats-grid">
            {stats.map((stat) => (
              <div className="employee-stat-card" key={stat.label}>
                <div className="employee-stat-indicator" style={{ background: stat.color }} />
                <p>{stat.label}</p>
                <strong>{stat.value}</strong>
              </div>
            ))}
          </div>

          <section className="card employee-recent-panel">
            <div className="employee-section-heading">
              <div>
                <h2>My Recent Enquiries</h2>
                <p className="mute">Your latest assigned customer enquiries.</p>
              </div>
              <Link to="/employee/leads">View all enquiries →</Link>
            </div>

            {enquiries.length === 0 ? (
              <p className="mute">No enquiries are currently assigned to you.</p>
            ) : (
              <div className="employee-table-wrap">
                <table className="enquiry-table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Product</th>
                      <th>Date</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enquiries.slice(0, 5).map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.customer_name}</strong>
                          <small>{item.company_name || "—"}</small>
                        </td>
                        <td>{item.product || "—"}</td>
                        <td>{new Date(item.created_at).toLocaleDateString("en-IN")}</td>
                        <td><span className="employee-status">{item.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="employee-quick-links">
            <Link to="/employee/leads">Manage Enquiries</Link>
            <Link to="/employee/customers">Customers</Link>
            <Link to="/employee/follow-ups">Follow-ups</Link>
            <Link to="/employee/quotations">Quotation Coordination</Link>
            <Link to="/employee/negotiations">Negotiations</Link>
          </div>
        </>
      )}
    </div>
  );
}
