import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

type Customer = {
  id: string;
  customer_name: string;
  company_name: string | null;
  phone: string | null;
  email: string | null;
  location: string | null;
  address: string | null;
  notes: string | null;
  created_at: string;
};

type CustomerForm = {
  customer_name: string;
  company_name: string;
  phone: string;
  email: string;
  location: string;
  address: string;
  notes: string;
};

const emptyForm: CustomerForm = {
  customer_name: "",
  company_name: "",
  phone: "",
  email: "",
  location: "",
  address: "",
  notes: "",
};

export default function Customers() {
  const { role } = useAuth();
  const canManage = role === "employee";

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<CustomerForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function loadCustomers() {
    setLoading(true);
    const { data, error } = await supabase
      .from("customers")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setError(error.message);
    } else {
      setCustomers((data ?? []) as Customer[]);
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadCustomers();
  }, []);

  const filteredCustomers = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return customers;

    return customers.filter((customer) =>
      [
        customer.customer_name,
        customer.company_name,
        customer.phone,
        customer.email,
        customer.location,
      ].some((value) => value?.toLowerCase().includes(term))
    );
  }, [customers, search]);

  function startAdd() {
    setEditingId(null);
    setForm(emptyForm);
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function startEdit(customer: Customer) {
    setEditingId(customer.id);
    setForm({
      customer_name: customer.customer_name ?? "",
      company_name: customer.company_name ?? "",
      phone: customer.phone ?? "",
      email: customer.email ?? "",
      location: customer.location ?? "",
      address: customer.address ?? "",
      notes: customer.notes ?? "",
    });
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage) return;

    setSaving(true);
    setError("");
    setSuccess("");

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      setError(authError?.message ?? "Your session has expired. Please log in again.");
      setSaving(false);
      return;
    }

    const values = {
      customer_name: form.customer_name.trim(),
      company_name: form.company_name.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      location: form.location.trim() || null,
      address: form.address.trim() || null,
      notes: form.notes.trim() || null,
    };

    if (!values.customer_name) {
      setError("Customer name is required.");
      setSaving(false);
      return;
    }

    const result = editingId
      ? await supabase
          .from("customers")
          .update({ ...values, updated_at: new Date().toISOString() })
          .eq("id", editingId)
      : await supabase
          .from("customers")
          .insert({ ...values, created_by: user.id });

    if (result.error) {
      setError(result.error.message);
    } else {
      setSuccess(editingId ? "Customer updated successfully." : "Customer added successfully.");
      closeForm();
      await loadCustomers();
    }

    setSaving(false);
  }

  return (
    <div className="customers-page">
      <div className="customers-heading">
        <div>
          <p className="customers-eyebrow">MARKETING CRM</p>
          <h1>Customers</h1>
          <p className="customers-subtitle">Manage and view your customer database.</p>
        </div>
        {canManage && (
          <button className="customer-primary-btn" onClick={startAdd}>
            + Add Customer
          </button>
        )}
      </div>

      {success && <div className="customer-success">{success}</div>}
      {error && !showForm && <div className="customer-error">{error}</div>}

      {showForm && canManage && (
        <section className="customer-form-panel">
          <div className="customer-form-heading">
            <h2>{editingId ? "Edit Customer" : "Add New Customer"}</h2>
            <button type="button" className="customer-close-btn" onClick={closeForm}>×</button>
          </div>

          <form className="customer-form" onSubmit={handleSubmit}>
            <label>
              Customer Name *
              <input
                required
                value={form.customer_name}
                onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                placeholder="Enter customer name"
              />
            </label>
            <label>
              Company Name
              <input
                value={form.company_name}
                onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                placeholder="Enter company name"
              />
            </label>
            <label>
              Phone
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="Phone number"
              />
            </label>
            <label>
              Email
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="Email address"
              />
            </label>
            <label>
              Location
              <input
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="City / area"
              />
            </label>
            <label>
              Address
              <input
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Full address"
              />
            </label>
            <label className="customer-notes-field">
              Notes
              <textarea
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Additional customer details"
                rows={3}
              />
            </label>

            {error && <p className="customer-error customer-form-error">{error}</p>}
            <div className="customer-form-actions">
              <button type="button" className="customer-cancel-btn" onClick={closeForm}>
                Cancel
              </button>
              <button type="submit" className="customer-primary-btn" disabled={saving}>
                {saving ? "Saving..." : editingId ? "Save Changes" : "Add Customer"}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="customers-list-panel">
        <div className="customers-toolbar">
          <div>
            <h2>Customer Directory</h2>
            <span>{filteredCustomers.length} customer{filteredCustomers.length === 1 ? "" : "s"}</span>
          </div>
          <input
            className="customer-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, company, phone, email..."
          />
        </div>

        {loading ? (
          <p className="customer-empty">Loading customers...</p>
        ) : filteredCustomers.length === 0 ? (
          <p className="customer-empty">
            {search ? "No customers match your search." : "No customers added yet."}
          </p>
        ) : (
          <div className="customer-table-wrap">
            <table className="customer-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Company</th>
                  <th>Phone</th>
                  <th>Email</th>
                  <th>Location</th>
                  {canManage && <th>Action</th>}
                </tr>
              </thead>
              <tbody>
                {filteredCustomers.map((customer) => (
                  <tr key={customer.id}>
                    <td className="customer-name-cell">{customer.customer_name}</td>
                    <td>{customer.company_name || "—"}</td>
                    <td>{customer.phone || "—"}</td>
                    <td>{customer.email || "—"}</td>
                    <td>{customer.location || "—"}</td>
                    {canManage && (
                      <td>
                        <button className="customer-edit-btn" onClick={() => startEdit(customer)}>
                          Edit
                        </button>
                      </td>
                    )}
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
