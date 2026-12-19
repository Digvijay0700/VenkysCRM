import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getSupabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import RecordModal, { DetailSection } from "../components/RecordModal";

type Enquiry = {
  id: string;
  customer_id: string | null;
  assigned_to: string;
  customer_name: string;
  company_name: string | null;
  phone: string;
  email: string | null;
  source: string;
  product: string | null;
  quantity: string | null;
  location: string | null;
  status: string;
  follow_up_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

type FollowUp = {
  id: string;
  enquiry_id: string;
  scheduled_date: string;
  is_completed: boolean;
};

type Customer = {
  customer_name: string;
  company_name: string | null;
  phone: string | null;
  email: string | null;
  location: string | null;
  address: string | null;
  notes: string | null;
};

const localDate = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

export default function EmployeeDashboard() {
  const { user } = useAuth();
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [wonThisMonth, setWonThisMonth] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedEnquiry, setSelectedEnquiry] = useState<Enquiry | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  useEffect(() => {
    if (!user) return;

    async function loadDashboard() {
      setLoading(true);
      setError("");

      const today = localDate();
      const monthStart = `${today.slice(0, 7)}-01`;

      const { data: enquiryData, error: enquiryError } = await getSupabase()
        .from("enquiries")
        .select("id, customer_id, assigned_to, customer_name, company_name, phone, email, source, product, quantity, location, status, follow_up_date, notes, created_at, updated_at")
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
          getSupabase()
            .from("follow_ups")
            .select("id, enquiry_id, scheduled_date, is_completed")
            .eq("employee_id", user!.id)
            .in("enquiry_id", enquiryIds),

          getSupabase()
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

  const today = localDate();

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

  const enquiryById = new Map(enquiries.map((item) => [item.id, item]));
  const pendingFollowUps = followUps
    .filter((item) => !item.is_completed)
    .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));
  const reminderGroups = [
    { key: "overdue", title: "Overdue", items: pendingFollowUps.filter((item) => item.scheduled_date < today), empty: "No overdue follow-ups." },
    { key: "today", title: "Due today", items: pendingFollowUps.filter((item) => item.scheduled_date === today), empty: "Nothing due today." },
    { key: "upcoming", title: "Upcoming", items: pendingFollowUps.filter((item) => item.scheduled_date > today), empty: "No upcoming follow-ups." },
  ];

  async function openEnquiry(enquiry: Enquiry) {
    setSelectedEnquiry(enquiry);
    setSelectedCustomer(null);
    setDetailError("");
    setDetailLoading(true);

    if (enquiry.customer_id) {
      const { data, error: customerError } = await getSupabase()
        .from("customers")
        .select("customer_name, company_name, phone, email, location, address, notes")
        .eq("id", enquiry.customer_id)
        .maybeSingle();

      if (customerError) setDetailError(customerError.message);
      else if (data) setSelectedCustomer(data);
    }

    setDetailLoading(false);
  }

  const stats = [
    { label: "My Active Enquiries", value: activeEnquiries, color: "#2563eb", path: "/employee/leads" },
    { label: "Today's Follow-ups", value: todayFollowUps, color: "#0891b2", path: "/employee/follow-ups?filter=today" },
    { label: "Overdue Follow-ups", value: overdueFollowUps, color: "#dc2626", path: "/employee/follow-ups?filter=overdue" },
    { label: "Waiting for Sales", value: waitingForSales, color: "#7c3aed", path: "/employee/quotations" },
    { label: "Won This Month", value: wonThisMonth, color: "#059669", path: "/employee/payments" },
  ];

  return (
    <div className="employee-dashboard">
      <div className="dashboard-heading">
        <div>
          <p className="dashboard-eyebrow">MARKETING WORKSPACE</p>
          <h1>Employee Dashboard</h1>
          <p className="mute">Your enquiries, follow-ups and performance.</p>
        </div>
        <Link to="/employee/leads?new=1" className="dashboard-primary-button">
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
              <Link
                className="employee-stat-card"
                key={stat.label}
                to={stat.path}
                aria-label={`Open ${stat.label}: ${stat.value}`}
              >
                <div className="employee-stat-indicator" style={{ background: stat.color }} />
                <p>{stat.label}</p>
                <strong>{stat.value}</strong>
              </Link>
            ))}
          </div>

          <div className="employee-home-columns">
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
                      <tr
                        key={item.id}
                        className="record-clickable"
                        tabIndex={0}
                        role="button"
                        aria-label={`View enquiry details for ${item.customer_name}`}
                        onClick={() => void openEnquiry(item)}
                        onKeyDown={(event) => {
                          if (event.target !== event.currentTarget) return;
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            void openEnquiry(item);
                          }
                        }}
                      >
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

          <aside className="employee-reminders-panel" aria-label="Follow-up reminders">
            <div className="employee-reminders-heading">
              <div>
                <p className="dashboard-eyebrow">YOUR WORK QUEUE</p>
                <h2>Follow-up reminders</h2>
              </div>
              <Link to="/employee/follow-ups" aria-label="View all follow-ups">View all →</Link>
            </div>
            {reminderGroups.map((group) => (
              <section className={`employee-reminder-group employee-reminder-${group.key}`} key={group.key}>
                <h3><span>{group.title}</span><strong>{group.items.length}</strong></h3>
                {group.items.length === 0 ? (
                  <p className="employee-reminder-empty">{group.empty}</p>
                ) : (
                  <ul>
                    {group.items.slice(0, 3).map((item) => {
                      const enquiry = enquiryById.get(item.enquiry_id);
                      return (
                        <li key={item.id}>
                          <Link to={`/employee/follow-ups?filter=${group.key}&reminder=${item.id}`}>
                            <strong>{enquiry?.customer_name || "Customer enquiry"}</strong>
                            <span>{item.scheduled_date === today ? "Today" : new Date(`${item.scheduled_date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                            <span className="employee-reminder-arrow" aria-hidden="true">→</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {group.items.length > 3 && <Link className="employee-reminder-more" to={`/employee/follow-ups?filter=${group.key}`}>+{group.items.length - 3} more</Link>}
              </section>
            ))}
          </aside>
          </div>

          <div className="employee-quick-links">
            <Link to="/employee/leads">Manage Enquiries</Link>
            <Link to="/employee/customers">Customers</Link>
            <Link to="/employee/follow-ups">Follow-ups</Link>
            <Link to="/employee/quotations">Quotation Coordination</Link>
            <Link to="/employee/payments">Advance Payments</Link>
          </div>
        </>
      )}
      {selectedEnquiry && (
        <RecordModal
          title={selectedEnquiry.customer_name}
          status={selectedEnquiry.status}
          onClose={() => setSelectedEnquiry(null)}
        >
          {detailError && <p className="customer-error">{detailError}</p>}
          {detailLoading ? (
            <p className="record-detail-empty">Loading enquiry details...</p>
          ) : (
            <>
              <DetailSection
                title="Customer information"
                fields={[
                  { label: "Customer", value: selectedCustomer?.customer_name ?? selectedEnquiry.customer_name },
                  { label: "Company", value: selectedCustomer?.company_name ?? selectedEnquiry.company_name },
                  { label: "Phone", value: selectedCustomer?.phone ?? selectedEnquiry.phone },
                  { label: "Email", value: selectedCustomer?.email ?? selectedEnquiry.email },
                  { label: "Location", value: selectedCustomer?.location ?? selectedEnquiry.location },
                  { label: "Address", value: selectedCustomer?.address },
                ]}
              />
              <DetailSection
                title="Enquiry information"
                fields={[
                  { label: "Product", value: selectedEnquiry.product },
                  { label: "Quantity", value: selectedEnquiry.quantity },
                  { label: "Source", value: selectedEnquiry.source },
                  { label: "Assigned employee", value: selectedEnquiry.assigned_to === user?.id ? "You" : null },
                  { label: "Follow-up date", value: selectedEnquiry.follow_up_date },
                  { label: "Created", value: new Date(selectedEnquiry.created_at).toLocaleString("en-IN") },
                  { label: "Last updated", value: selectedEnquiry.updated_at ? new Date(selectedEnquiry.updated_at).toLocaleString("en-IN") : null },
                  { label: "Customer notes", value: selectedCustomer?.notes },
                  { label: "Enquiry notes", value: selectedEnquiry.notes },
                ]}
              />
            </>
          )}
        </RecordModal>
      )}
    </div>
  );
}
