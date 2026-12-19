import { useEffect, useMemo, useState } from "react";
import { getSupabase, supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import RecordModal, { DetailSection } from "../components/RecordModal";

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
  is_archived: boolean;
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

type RelatedEnquiry = {
  id: string;
  customer_name: string;
  status: string;
  product: string | null;
  created_at: string;
  follow_up_date: string | null;
};

type RelatedFollowUp = {
  id: string;
  enquiry_id: string;
  scheduled_date: string;
  customer_response: string | null;
  notes: string | null;
  completed_at: string | null;
  next_follow_up_date: string | null;
  is_completed: boolean;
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
  const canManage = role === "admin" || role === "employee";
  const canDelete = role === "admin";

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState<CustomerForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerToDelete, setCustomerToDelete] = useState<Customer | null>(null);
  const [relatedEnquiries, setRelatedEnquiries] = useState<RelatedEnquiry[]>([]);
  const [relatedFollowUps, setRelatedFollowUps] = useState<RelatedFollowUp[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  async function loadCustomers() {
    setLoading(true);
    const { data, error } = await getSupabase()
      .from("customers")
      .select("*")
      .eq("is_archived", canDelete ? showArchived : false)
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
  }, [showArchived]);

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

  async function openCustomer(customer: Customer) {
    setSelectedCustomer(customer);
    setRelatedEnquiries([]);
    setRelatedFollowUps([]);
    setDetailError("");
    setDetailLoading(true);

    const { data: enquiryData, error: enquiryError } = await supabase
      .from("enquiries")
      .select("id, customer_name, status, product, created_at, follow_up_date")
      .eq("customer_id", customer.id)
      .order("created_at", { ascending: false });

    if (enquiryError) {
      setDetailError(enquiryError.message);
      setDetailLoading(false);
      return;
    }

    const linked = (enquiryData ?? []) as RelatedEnquiry[];
    setRelatedEnquiries(linked);

    if (linked.length > 0) {
      const { data, error } = await supabase
        .from("follow_ups")
        .select("id, enquiry_id, scheduled_date, customer_response, notes, completed_at, next_follow_up_date, is_completed")
        .in("enquiry_id", linked.map((item) => item.id))
        .order("scheduled_date", { ascending: false });

      if (error) setDetailError(error.message);
      else setRelatedFollowUps((data ?? []) as RelatedFollowUp[]);
    }

    setDetailLoading(false);
  }

  function startAdd() {
    setSelectedCustomer(null);
    setEditingId(null);
    setForm(emptyForm);
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function startEdit(customer: Customer) {
    setSelectedCustomer(customer);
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

  async function deleteCustomer() {
    if (!canDelete || !customerToDelete) return;
    setSaving(true);
    setError("");
    setSuccess("");
    const { data, error } = await getSupabase().rpc("admin_delete_customer", {
      p_customer_id: customerToDelete.id,
    });
    if (error) {
      setError(`Could not permanently delete customer: ${error.message}`);
      setSaving(false);
      return;
    }
    const deletedEnquiries = Number(data?.deleted_enquiries) || 0;
    setSuccess(`Customer ${customerToDelete.customer_name} and ${deletedEnquiries} matching ${deletedEnquiries === 1 ? "lead" : "leads"} permanently deleted.`);
    setCustomerToDelete(null);
    setSelectedCustomer(null);
    setRelatedEnquiries([]);
    setRelatedFollowUps([]);
    await loadCustomers();
    setSaving(false);
  }

  function requestCustomerDelete(customer: Customer) {
    setSelectedCustomer(null);
    setCustomerToDelete(customer);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage) return;

    setSaving(true);
    setError("");
    setSuccess("");

    const { data: { user }, error: authError } = await getSupabase().auth.getUser();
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
      ? await getSupabase()
          .from("customers")
          .update({ ...values, updated_at: new Date().toISOString() })
          .eq("id", editingId)
      : await getSupabase()
          .from("customers")
          .insert({ ...values, created_by: user.id });

    if (result.error) {
      setError(result.error.message);
    } else {
      setSuccess(editingId ? "Customer updated successfully." : "Customer added successfully.");
      if (editingId) {
        setSelectedCustomer((current) => current ? { ...current, ...values } : current);
      }
      closeForm();
      await loadCustomers();
    }

    setSaving(false);
  }

  const customerForm = showForm && canManage && (
    <section className="customer-form-panel">
      <div className="customer-form-heading">
        <h2>{editingId ? "Edit Customer" : "Add New Customer"}</h2>
        <button type="button" className="customer-close-btn" onClick={closeForm}>×</button>
      </div>

      <form className="customer-form" onSubmit={handleSubmit}>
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
          Phone
          <input value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="Phone number" />
        </label>
        <label>
          Email
          <input type="email" value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="Email address" />
        </label>
        <label>
          Location
          <input value={form.location}
            onChange={(e) => setForm({ ...form, location: e.target.value })}
            placeholder="City / area" />
        </label>
        <label>
          Address
          <input value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder="Full address" />
        </label>
        <label className="customer-notes-field">
          Notes
          <textarea value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Additional customer details" rows={3} />
        </label>

        {error && <p className="customer-error customer-form-error">{error}</p>}
        <div className="customer-form-actions">
          <button type="button" className="customer-cancel-btn" disabled={saving} onClick={closeForm}>
            Cancel
          </button>
          <button type="submit" className="customer-primary-btn" disabled={saving}>
            {saving ? "Saving..." : editingId ? "Save Changes" : "Add Customer"}
          </button>
        </div>
      </form>
    </section>
  );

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

      {showForm && !editingId && customerForm}

      {selectedCustomer && (
        <RecordModal
          title={selectedCustomer.customer_name}
          status={selectedCustomer.is_archived ? "Archived" : "Customer"}
          onClose={() => {
            setSelectedCustomer(null);
            closeForm();
          }}
        >
          {detailError && <p className="customer-error">{detailError}</p>}
          {showForm && editingId === selectedCustomer.id ? customerForm : (
            <>
              <div className="record-detail-actions">
                {canManage && (
                  <button type="button" className="btn-primary" onClick={() => startEdit(selectedCustomer)}>
                    Edit Customer
                  </button>
                )}
                {canDelete && <button type="button" className="customer-delete-btn" onClick={() => requestCustomerDelete(selectedCustomer)}>Delete Permanently</button>}
              </div>
              <DetailSection
                title="Customer information"
                fields={[
                  { label: "Customer", value: selectedCustomer.customer_name },
                  { label: "Company", value: selectedCustomer.company_name },
                  { label: "Phone", value: selectedCustomer.phone },
                  { label: "Email", value: selectedCustomer.email },
                  { label: "Location", value: selectedCustomer.location },
                  { label: "Address", value: selectedCustomer.address },
                  { label: "Customer notes", value: selectedCustomer.notes },
                  { label: "Created", value: new Date(selectedCustomer.created_at).toLocaleString("en-IN") },
                ]}
              />
              <DetailSection title="Related enquiries">
                {detailLoading ? <p className="record-detail-empty">Loading related enquiries...</p> :
                  relatedEnquiries.length === 0 ? <p className="record-detail-empty">No linked enquiries found.</p> :
                  <div className="record-detail-list">
                    {relatedEnquiries.map((item) => (
                      <div className="record-detail-list-item" key={item.id}>
                        <strong>{item.customer_name} · {item.status}</strong>
                        <span>{[
                          item.product && `Product: ${item.product}`,
                          `Created: ${new Date(item.created_at).toLocaleDateString("en-IN")}`,
                          item.follow_up_date && `Follow-up: ${item.follow_up_date}`,
                        ].filter(Boolean).join(" · ")}</span>
                      </div>
                    ))}
                  </div>}
              </DetailSection>
              <DetailSection title="Interaction history">
                {detailLoading ? <p className="record-detail-empty">Loading interactions...</p> :
                  relatedFollowUps.length === 0 ? <p className="record-detail-empty">No follow-up interactions recorded.</p> :
                  <div className="record-detail-list">
                    {relatedFollowUps.map((item) => (
                      <div className="record-detail-list-item" key={item.id}>
                        <strong>{item.scheduled_date} · {item.is_completed ? "Completed" : "Scheduled"}</strong>
                        <span>{[
                          item.customer_response,
                          item.notes,
                          item.next_follow_up_date && `Next follow-up: ${item.next_follow_up_date}`,
                        ].filter(Boolean).join(" · ") || "No interaction notes recorded."}</span>
                      </div>
                    ))}
                  </div>}
              </DetailSection>
            </>
          )}
        </RecordModal>
      )}

      <section className="customers-list-panel">
        <div className="customers-toolbar">
          <div>
            <h2>Customer Directory</h2>
            <span>{filteredCustomers.length} customer{filteredCustomers.length === 1 ? "" : "s"}</span>
          </div>
          {canDelete && (
            <button
              type="button"
              className="customer-edit-btn"
              onClick={() => {
                setShowArchived(value => !value);
                setSearch("");
                closeForm();
                setError("");
                setSuccess("");
              }}
            >
              {showArchived ? "View Active Customers" : "View Archived Customers"}
            </button>
          )}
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
                  <tr
                    key={customer.id}
                    className="record-clickable"
                    tabIndex={0}
                    role="button"
                    aria-label={`View customer details for ${customer.customer_name}`}
                    onClick={() => void openCustomer(customer)}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        void openCustomer(customer);
                      }
                    }}
                  >
                    <td className="customer-name-cell">{customer.customer_name}</td>
                    <td>{customer.company_name || "—"}</td>
                    <td>{customer.phone || "—"}</td>
                    <td>{customer.email || "—"}</td>
                    <td>{customer.location || "—"}</td>
                    {canManage && (
                      <td>
                        <button className="customer-edit-btn" onClick={(event) => {
                          event.stopPropagation();
                          startEdit(customer);
                        }}>
                          Edit
                        </button>
                        {canDelete && (
                          <button
                            className="customer-delete-btn"
                            onClick={(event) => {
                              event.stopPropagation();
                              requestCustomerDelete(customer);
                            }}
                          >
                            Delete permanently
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {customerToDelete && canDelete && (
        <RecordModal
          title="Delete customer permanently?"
          status="Cannot be undone"
          onClose={() => { if (!saving) setCustomerToDelete(null); }}
        >
          <p>This permanently deletes <strong>{customerToDelete.customer_name}</strong> and removes its linked enquiries plus unlinked leads matching its phone, email, or exact name and company. Related quotations, follow-ups, payment records, assignment history, notifications, and Sales requests will also be deleted from admin and employee views.</p>
          {error && <p className="customer-error">{error}</p>}
          <div className="record-detail-actions">
            <button type="button" className="btn-secondary" disabled={saving} onClick={() => setCustomerToDelete(null)}>Cancel</button>
            <button type="button" className="customer-delete-btn" disabled={saving} onClick={() => void deleteCustomer()}>{saving ? "Deleting…" : "Delete permanently"}</button>
          </div>
        </RecordModal>
      )}
    </div>
  );
}
