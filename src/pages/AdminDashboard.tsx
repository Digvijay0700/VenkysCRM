import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getSupabase } from "../lib/supabase";

type RecentEnquiry = {
  id: string;
  customer_name: string;
  phone: string;
  source: string;
  status: string;
  created_at: string;
};

export default function AdminDashboard() {
  const [stats, setStats] = useState([
    { label: "Total Customers", value: "...", note: "Customer records", path: "/admin/customers" },
    { label: "Total Enquiries", value: "...", note: "All enquiries", path: "/admin/leads" },
    { label: "Pending Follow-ups", value: "...", note: "Awaiting completion", path: "/admin/follow-ups" },
    { label: "Quotation Requests", value: "...", note: "Sales coordination", path: "/admin/quotations" },
  ]);
  const [recentEnquiries, setRecentEnquiries] = useState<RecentEnquiry[]>([]);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadDashboard() {
      const [customers, enquiries, followUps, quotations, recent, statuses] =
        await Promise.all([
          getSupabase().from("customers").select("id", { count: "exact", head: true }),
          getSupabase().from("enquiries").select("id", { count: "exact", head: true }),
          getSupabase().from("follow_ups").select("id", { count: "exact", head: true }).eq("is_completed", false),
          getSupabase().from("quotation_requests").select("id", { count: "exact", head: true }),
          getSupabase().from("enquiries")
            .select("id, customer_name, phone, source, status, created_at")
            .order("created_at", { ascending: false }).limit(7),
          getSupabase().from("enquiries").select("status"),
        ]);

      const failure = customers.error || enquiries.error || followUps.error ||
        quotations.error || recent.error || statuses.error;

      if (failure) {
        setError(failure.message);
      } else {
        setStats([
          { label: "Total Customers", value: String(customers.count ?? 0), note: "Customer records", path: "/admin/customers" },
          { label: "Total Enquiries", value: String(enquiries.count ?? 0), note: "All enquiries", path: "/admin/leads" },
          { label: "Pending Follow-ups", value: String(followUps.count ?? 0), note: "Awaiting completion", path: "/admin/follow-ups" },
          { label: "Quotation Requests", value: String(quotations.count ?? 0), note: "Sales coordination", path: "/admin/quotations" },
        ]);
        setRecentEnquiries((recent.data ?? []) as RecentEnquiry[]);
        const counts: Record<string, number> = {};
        (statuses.data ?? []).forEach((item) => {
          counts[item.status] = (counts[item.status] || 0) + 1;
        });
        setStatusCounts(counts);
      }
      setLoading(false);
    }
    loadDashboard();
  }, []);

  return (
    <div className="admin-dashboard">
      <div className="dashboard-heading">
        <div>
          <p className="dashboard-eyebrow">BALA INDUSTRIES / ADMIN</p>
          <h1>Dashboard Overview</h1>
          <p className="mute">Marketing department overview and performance.</p>
        </div>
        <div className="dashboard-date">
          {new Date().toLocaleDateString("en-IN", {
            day: "numeric", month: "long", year: "numeric",
          })}
        </div>
      </div>

      {error && <p className="enquiry-error">{error}</p>}

      <div className="dashboard-stats">
        {stats.map((stat) => (
          <Link to={stat.path} className="dashboard-stat" key={stat.label}>
            <p>{stat.label}</p>
            <h2>{loading ? "..." : stat.value}</h2>
            <span>{stat.note}</span>
          </Link>
        ))}
      </div>

      <div className="dashboard-sections">
        <section className="dashboard-panel">
          <div className="dashboard-panel-heading">
            <h2>Recent Enquiries</h2>
            <Link to="/admin/leads">View all</Link>
          </div>
          {loading ? <p className="mute">Loading...</p> :
            recentEnquiries.length === 0 ? <p className="mute">No enquiries yet.</p> :
            <div className="dashboard-quick-links">
              {recentEnquiries.map((item) => (
                <div className="dashboard-quick-link" key={item.id}>
                  <div>
                    <h3>{item.customer_name}</h3>
                    <p>{item.phone} · {item.source}</p>
                  </div>
                  <span>{item.status}</span>
                </div>
              ))}
            </div>}
        </section>

        <section className="dashboard-panel">
          <div className="dashboard-panel-heading">
            <h2>Enquiry Pipeline</h2>
            <Link to="/admin/reports">Full reports</Link>
          </div>
          {Object.entries(statusCounts).length === 0 ? <p className="mute">No pipeline data.</p> :
            <div className="dashboard-quick-links">
              {Object.entries(statusCounts).sort((a, b) => b[1] - a[1]).map(([status, count]) => (
                <div className="dashboard-quick-link" key={status}>
                  <div><h3>{status}</h3></div>
                  <strong>{count}</strong>
                </div>
              ))}
            </div>}
        </section>
      </div>

      <section className="dashboard-panel">
        <div className="dashboard-panel-heading"><h2>Admin Quick Access</h2></div>
        <div className="dashboard-quick-links">
          {[
            ["Customers", "Customer records", "/admin/customers"],
            ["Enquiries", "All Marketing enquiries", "/admin/leads"],
            ["Follow-ups", "Follow-up monitoring", "/admin/follow-ups"],
            ["Reports", "Department performance", "/admin/reports"],
            ["Employees", "Employee accounts and assignments", "/admin/employees"],
          ].map(([title, description, path]) => (
            <Link to={path} className="dashboard-quick-link" key={title}>
              <div><h3>{title}</h3><p>{description}</p></div><span>→</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
