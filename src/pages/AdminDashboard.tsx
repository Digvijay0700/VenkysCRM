import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";

type RecentEnquiry = {
  id: string;
  customer_name: string;
  phone: string;
  source: string;
  status: string;
  created_at: string;
};

export default function AdminDashboard() {
  const [enquiryCount, setEnquiryCount] = useState<number | null>(null);
  const [recentEnquiries, setRecentEnquiries] = useState<RecentEnquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadDashboard() {
      const [countResult, recentResult] = await Promise.all([
        supabase.from("enquiries").select("*", { count: "exact", head: true }),
        supabase
          .from("enquiries")
          .select("id, customer_name, phone, source, status, created_at")
          .order("created_at", { ascending: false })
          .limit(5),
      ]);

      if (countResult.error || recentResult.error) {
        setError(countResult.error?.message || recentResult.error?.message || "Unable to load dashboard.");
      } else {
        setEnquiryCount(countResult.count ?? 0);
        setRecentEnquiries(recentResult.data ?? []);
      }

      setLoading(false);
    }

    loadDashboard();
  }, []);

  const stats = [
    { label: "Total Customers", value: "—", note: "Customer module pending", path: "/admin/customers" },
    { label: "Total Enquiries", value: loading ? "..." : String(enquiryCount ?? 0), note: "Saved enquiries", path: "/admin/leads" },
    { label: "Pending Follow-ups", value: "—", note: "Follow-up module pending", path: "/admin/follow-ups" },
    { label: "Total Quotations", value: "—", note: "Quotation module pending", path: "/admin/quotations" },
  ];

  return (
    <div className="admin-dashboard">
      <div className="dashboard-heading">
        <div>
          <p className="dashboard-eyebrow">BALA INDUSTRIES / ADMIN</p>
          <h1>Dashboard Overview</h1>
          <p className="mute">Welcome to your Marketing Management CRM.</p>
        </div>
        <div className="dashboard-date">
          {new Date().toLocaleDateString("en-IN", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </div>
      </div>

      <div className="dashboard-stats">
        {stats.map((stat) => (
          <Link to={stat.path} className="dashboard-stat" key={stat.label}>
            <p>{stat.label}</p>
            <h2>{stat.value}</h2>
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

          {error ? (
            <p className="enquiry-error">{error}</p>
          ) : loading ? (
            <p className="mute">Loading enquiries...</p>
          ) : recentEnquiries.length === 0 ? (
            <div className="dashboard-empty">
              <div className="dashboard-empty-icon">📋</div>
              <h3>No enquiries yet</h3>
              <p>New customer enquiries will appear here.</p>
              <Link to="/admin/leads" className="dashboard-link-button">
                Open Enquiries
              </Link>
            </div>
          ) : (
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
            </div>
          )}
        </section>

        <section className="dashboard-panel">
          <div className="dashboard-panel-heading">
            <h2>Quick Access</h2>
          </div>
          <div className="dashboard-quick-links">
            {[
              { title: "Customers", description: "Manage customer records", path: "/admin/customers" },
              { title: "Enquiries", description: "Track incoming enquiries", path: "/admin/leads" },
              { title: "Follow-ups", description: "Manage customer follow-ups", path: "/admin/follow-ups" },
              { title: "Employee Management", description: "Manage CRM employees", path: "/admin/employees" },
            ].map((item) => (
              <Link to={item.path} className="dashboard-quick-link" key={item.title}>
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </div>
                <span>→</span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
