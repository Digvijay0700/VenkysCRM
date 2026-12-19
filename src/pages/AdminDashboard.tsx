import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getSupabase } from "../lib/supabase";
import RecordModal, { DetailSection } from "../components/RecordModal";

type RecentEnquiry = {
  id: string;
  customer_id: string | null;
  customer_name: string;
  company_name: string | null;
  phone: string;
  email: string | null;
  source: string;
  product: string | null;
  quantity: string | null;
  location: string | null;
  status: string;
  notes: string | null;
  follow_up_date: string | null;
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
};

export default function AdminDashboard() {
  const [stats, setStats] = useState([
    { label: "Total Customers", value: "...", note: "Customer records", path: "/admin/customers" },
    { label: "Total Enquiries", value: "...", note: "All enquiries", path: "/admin/leads" },
    { label: "Pending Follow-ups", value: "...", note: "Awaiting completion", path: "/admin/follow-ups" },
    { label: "Quotation Requests", value: "...", note: "Sales coordination", path: "/admin/quotations" },
  ]);
  const [recentEnquiries, setRecentEnquiries] = useState<RecentEnquiry[]>([]);
  const [allEnquiries, setAllEnquiries] = useState<RecentEnquiry[]>([]);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [selectedEnquiry, setSelectedEnquiry] = useState<RecentEnquiry | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<string | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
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
            .select("id, customer_id, customer_name, company_name, phone, email, source, product, quantity, location, status, notes, follow_up_date, assigned_to, created_at, updated_at")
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

  async function openPipelineStatus(status: string) {
    setSelectedStatus(status);
    setStatusLoading(true);
    setError("");
    const { data, error: enquiryError } = await getSupabase().from("enquiries")
      .select("id, customer_id, customer_name, company_name, phone, email, source, product, quantity, location, status, notes, follow_up_date, assigned_to, created_at, updated_at")
      .eq("status", status).order("created_at", { ascending: false });
    if (enquiryError) setError(enquiryError.message);
    else setAllEnquiries((data ?? []) as RecentEnquiry[]);
    setStatusLoading(false);
  }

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
                <button type="button" className="dashboard-quick-link dashboard-action-link" key={item.id} onClick={() => setSelectedEnquiry(item)}>
                  <div>
                    <h3>{item.customer_name}</h3>
                    <p>{item.phone} · {item.source}</p>
                  </div>
                  <span>{item.status}</span>
                </button>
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
                <button type="button" className="dashboard-quick-link dashboard-action-link" key={status} onClick={() => void openPipelineStatus(status)}>
                  <div><h3>{status}</h3></div>
                  <strong>{count}</strong>
                </button>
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
      {selectedStatus && (
        <RecordModal title={`${selectedStatus} Enquiries`} status={`${statusCounts[selectedStatus] || 0} enquiries`} onClose={() => setSelectedStatus(null)}>
          <div className="admin-enquiry-results">
            {statusLoading ? <p className="record-detail-empty">Loading enquiries…</p> : allEnquiries.map((item) => (
              <button type="button" className="dashboard-quick-link dashboard-action-link" key={item.id} onClick={() => { setSelectedStatus(null); setSelectedEnquiry(item); }}>
                <div><h3>{item.customer_name}</h3><p>{[
                  item.company_name,
                  item.phone,
                  item.email,
                  item.product && `${item.product}${item.quantity ? ` · ${item.quantity}` : ""}`,
                  item.location,
                  item.source,
                  item.follow_up_date && `Follow-up ${item.follow_up_date}`,
                  item.notes,
                ].filter(Boolean).join(" · ")}</p></div>
                <span>{new Date(item.created_at).toLocaleDateString("en-IN")}</span>
              </button>
            ))}
          </div>
        </RecordModal>
      )}
      {selectedEnquiry && (
        <RecordModal title={selectedEnquiry.customer_name} status={selectedEnquiry.status} onClose={() => setSelectedEnquiry(null)}>
          <DetailSection title="Customer information" fields={[
            { label: "Customer", value: selectedEnquiry.customer_name },
            { label: "Company", value: selectedEnquiry.company_name },
            { label: "Phone", value: selectedEnquiry.phone },
            { label: "Email", value: selectedEnquiry.email },
            { label: "Location", value: selectedEnquiry.location },
          ]} />
          <DetailSection title="Enquiry details" fields={[
            { label: "Product", value: selectedEnquiry.product },
            { label: "Quantity", value: selectedEnquiry.quantity },
            { label: "Source", value: selectedEnquiry.source },
            { label: "Status", value: selectedEnquiry.status },
            { label: "Follow-up date", value: selectedEnquiry.follow_up_date },
            { label: "Enquiry notes", value: selectedEnquiry.notes },
            { label: "Assigned employee ID", value: selectedEnquiry.assigned_to },
            { label: "Created", value: new Date(selectedEnquiry.created_at).toLocaleString("en-IN") },
            { label: "Last updated", value: selectedEnquiry.updated_at ? new Date(selectedEnquiry.updated_at).toLocaleString("en-IN") : null },
          ]} />
        </RecordModal>
      )}
    </div>
  );
}
