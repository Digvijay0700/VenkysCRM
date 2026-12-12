import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";

type Enquiry = {
  id: string;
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
  created_at: string;
};

const sources = [
  "Direct Call",
  "Email",
  "Website",
  "Existing Customer",
  "Sales Representative",
  "WhatsApp",
];

const statuses = [
  "New",
  "Contacted",
  "Follow-up",
  "Qualified",
  "Converted",
  "Lost",
];

const initialForm = {
  customer_name: "",
  company_name: "",
  phone: "",
  email: "",
  source: "Direct Call",
  product: "",
  quantity: "",
  location: "",
  notes: "",
  follow_up_date: "",
};

export default function Enquiries() {
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadEnquiries() {
    setLoading(true);
    setError("");

    const { data, error } = await supabase
      .from("enquiries")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setError(error.message);
    } else {
      setEnquiries((data ?? []) as Enquiry[]);
    }

    setLoading(false);
  }

  useEffect(() => {
    loadEnquiries();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      setError("Your session could not be verified. Please log in again.");
      setSaving(false);
      return;
    }

    const { error } = await supabase.from("enquiries").insert({
      ...form,
      created_by: user.id,
      assigned_to: user.id,
      customer_name: form.customer_name.trim(),
      phone: form.phone.trim(),
      company_name: form.company_name.trim() || null,
      email: form.email.trim() || null,
      product: form.product.trim() || null,
      quantity: form.quantity.trim() || null,
      location: form.location.trim() || null,
      notes: form.notes.trim() || null,
      follow_up_date: form.follow_up_date || null,
    });

    if (error) {
      setError(error.message);
    } else {
      setForm(initialForm);
      setShowForm(false);
      setMessage("Enquiry added successfully.");
      await loadEnquiries();
    }

    setSaving(false);
  }

  async function updateStatus(id: string, status: string) {
    setError("");
    setMessage("");

    const { error } = await supabase
      .from("enquiries")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      setError(error.message);
    } else {
      setMessage("Enquiry status updated.");
      await loadEnquiries();
    }
  }

  const filteredEnquiries = enquiries.filter((item) => {
    const searchText = search.toLowerCase();

    const matchesSearch = [
      item.customer_name,
      item.company_name ?? "",
      item.phone,
      item.email ?? "",
      item.product ?? "",
    ].some((value) => value.toLowerCase().includes(searchText));

    const matchesStatus = filter === "All" || item.status === filter;

    return matchesSearch && matchesStatus;
  });

  return (
    <div className="enquiries-page">
      <div className="enquiries-heading">
        <div>
          <p className="dashboard-eyebrow">CUSTOMER MANAGEMENT</p>
          <h1>Enquiries</h1>
          <p className="mute">Record and track incoming customer enquiries.</p>
        </div>
        <button onClick={() => setShowForm(!showForm)}>
          {showForm ? "Close Form" : "+ Add Enquiry"}
        </button>
      </div>

      {message && <div className="enquiry-message">{message}</div>}
      {error && <div className="enquiry-error">{error}</div>}

      {showForm && (
        <section className="enquiry-form-panel">
          <h2>New Customer Enquiry</h2>
          <form onSubmit={handleSubmit} className="enquiry-form">
            <label>
              Customer Name *
              <input required value={form.customer_name}
                onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                placeholder="Enter customer name" />
            </label>
            <label>
              Company Name
              <input value={form.company_name}
                onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                placeholder="Enter company name" />
            </label>
            <label>
              Phone Number *
              <input required type="tel" value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="Enter phone number" />
            </label>
            <label>
              Email
              <input type="email" value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="Enter email address" />
            </label>
            <label>
              Enquiry Source *
              <select value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value })}>
                {sources.map((source) => <option key={source}>{source}</option>)}
              </select>
            </label>
            <label>
              Product Interested In
              <input value={form.product}
                onChange={(e) => setForm({ ...form, product: e.target.value })}
                placeholder="Product name" />
            </label>
            <label>
              Quantity
              <input value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                placeholder="e.g. 500 kg" />
            </label>
            <label>
              Location
              <input value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="City / State" />
            </label>
            <label>
              Follow-up Date
              <input type="date" value={form.follow_up_date}
                onChange={(e) => setForm({ ...form, follow_up_date: e.target.value })} />
            </label>
            <label className="enquiry-full-width">
              Notes
              <textarea rows={3} value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Additional enquiry details" />
            </label>
            <div className="enquiry-form-actions enquiry-full-width">
              <button type="button" className="enquiry-cancel"
                onClick={() => setShowForm(false)}>Cancel</button>
              <button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save Enquiry"}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="enquiry-list-panel">
        <div className="enquiry-toolbar">
          <input value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, phone, company or product..." />
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="All">All Statuses</option>
            {statuses.map((status) => <option key={status}>{status}</option>)}
          </select>
        </div>

        <div className="enquiry-count">
          Showing {filteredEnquiries.length} of {enquiries.length} enquiries
        </div>

        {loading ? (
          <p className="mute">Loading enquiries...</p>
        ) : filteredEnquiries.length === 0 ? (
          <div className="enquiry-empty">
            <h3>No enquiries found</h3>
            <p>Add an enquiry to start building your customer pipeline.</p>
          </div>
        ) : (
          <div className="enquiry-table-wrap">
            <table className="enquiry-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Phone</th>
                  <th>Source</th>
                  <th>Product</th>
                  <th>Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredEnquiries.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.customer_name}</strong>
                      <small>{item.company_name || item.email || "—"}</small>
                    </td>
                    <td>{item.phone}</td>
                    <td>{item.source}</td>
                    <td>{item.product || "—"}</td>
                    <td>{new Date(item.created_at).toLocaleDateString("en-IN")}</td>
                    <td>
                      <select className="enquiry-status-select"
                        value={item.status}
                        onChange={(e) => updateStatus(item.id, e.target.value)}>
                        {statuses.map((status) => <option key={status}>{status}</option>)}
                      </select>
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
