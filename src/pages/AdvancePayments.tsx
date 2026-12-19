import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import RecordModal, { DetailSection } from "../components/RecordModal";

type Payment = {
  id: string;
  enquiry_id: string;
  amount?: number;
  payment_date: string;
  transaction_reference: string;
  recorded_by: string;
  created_at: string;
};

type Enquiry = {
  id: string;
  customer_name: string;
  company_name?: string | null;
  phone: string;
  product?: string | null;
  quantity?: string | null;
  status?: string;
  created_at?: string;
};

type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
};

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default function AdvancePayments() {
  const { user, role } = useAuth();
  const isEmployee = role === "employee";
  const [payments, setPayments] = useState<Payment[]>([]);
  const [enquiries, setEnquiries] = useState<Record<string, Enquiry>>({});
  const [queue, setQueue] = useState<Enquiry[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [selected, setSelected] = useState<Enquiry | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [form, setForm] = useState({ amount: "", payment_date: today(), transaction_reference: "" });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setError("");

    if (isEmployee) {
      if (!user) {
        setPayments([]);
        setQueue([]);
        setLoading(false);
        return;
      }

      const { data, error } = await supabase
        .from("enquiries")
        .select("id, customer_name, company_name, phone, product, quantity, status, created_at")
        .eq("assigned_to", user.id)
        .order("created_at", { ascending: false });

      if (error) {
        setError(error.message);
        setLoading(false);
        return;
      }

      const assigned = (data ?? []) as Enquiry[];
      const assignedById = Object.fromEntries(assigned.map((item) => [item.id, item]));
      setEnquiries(assignedById);
      setQueue(assigned.filter((item) => item.status === "Awaiting Advance Payment"));

      if (assigned.length === 0) {
        setPayments([]);
        setLoading(false);
        return;
      }

      const paymentResult = await supabase
        .from("advance_payments")
        .select("id, enquiry_id, payment_date, transaction_reference, recorded_by, created_at")
        .order("payment_date", { ascending: false });

      if (paymentResult.error) setError(paymentResult.error.message);
      else setPayments((paymentResult.data ?? []) as Payment[]);
      setLoading(false);
      return;
    }

    const result = await supabase.rpc("admin_list_advance_payments", {
      p_enquiry_id: null,
    });

    if (result.error) {
      setError(result.error.message);
      setLoading(false);
      return;
    }

    const rows = (result.data ?? []) as Payment[];
    setPayments(rows);

    const queueResult = await supabase
      .from("enquiries")
      .select("id, customer_name, phone, status")
      .eq("status", "Awaiting Advance Payment")
      .order("created_at", { ascending: false });

    if (queueResult.error) setError(queueResult.error.message);
    else setQueue((queueResult.data ?? []) as Enquiry[]);

    const enquiryIds = [...new Set(rows.map(row => row.enquiry_id))];
    const employeeIds = [...new Set(rows.map(row => row.recorded_by))];

    const [enquiryResult, profileResult] = await Promise.all([
      enquiryIds.length
        ? supabase.from("enquiries").select("id, customer_name, company_name, phone, product, quantity, status, created_at").in("id", enquiryIds)
        : Promise.resolve({ data: [], error: null }),
      employeeIds.length
        ? supabase.from("profiles").select("id, full_name, email").in("id", employeeIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (enquiryResult.error || profileResult.error) {
      setError(enquiryResult.error?.message || profileResult.error?.message || "Unable to load payment details.");
    } else {
      setEnquiries(Object.fromEntries((enquiryResult.data ?? []).map((row: Enquiry) => [row.id, row])));
      setProfiles(Object.fromEntries((profileResult.data ?? []).map((row: Profile) => [row.id, row])));
    }
    setLoading(false);
  }, [isEmployee, user]);

  useEffect(() => { loadPayments(); }, [loadPayments]);

  async function recordPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !user) return;

    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0 || !form.payment_date || !form.transaction_reference.trim()) {
      setError("Enter a valid amount, payment date and transaction reference.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    const { error: transactionError } = await supabase.rpc(
      "record_advance_payment_and_win",
      {
        p_enquiry_id: selected.id,
        p_amount: amount,
        p_payment_date: form.payment_date,
        p_transaction_reference: form.transaction_reference.trim(),
      }
    );

    if (transactionError) {
      setError(transactionError.message);
      setSaving(false);
      return;
    }

    setSelected(null);
    setForm({ amount: "", payment_date: today(), transaction_reference: "" });
    await loadPayments();
    setMessage("Payment recorded. Stock deducted, enquiry marked Won and handed over to Sales.");
    setSaving(false);
  }

  const money = (amount: number) => new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR", maximumFractionDigits: 2,
  }).format(amount);

  const enquiryForPayment = (payment: Payment) => enquiries[payment.enquiry_id];
  const paymentStatus = (payment: Payment) =>
    enquiryForPayment(payment)?.status === "Won" ? "Completed" : "Recorded";

  const paymentModal = selectedPayment && (
    <RecordModal
      title={enquiryForPayment(selectedPayment)?.customer_name || "Advance payment"}
      status={paymentStatus(selectedPayment)}
      onClose={() => setSelectedPayment(null)}
    >
      <DetailSection
        title="Payment information"
        fields={[
          ...(!isEmployee && selectedPayment.amount !== undefined
            ? [{ label: "Amount", value: money(Number(selectedPayment.amount)) }]
            : []),
          { label: "Payment date", value: selectedPayment.payment_date },
          { label: "Transaction reference", value: selectedPayment.transaction_reference },
          { label: "Payment status", value: paymentStatus(selectedPayment) },
          { label: "Recorded by", value: selectedPayment.recorded_by === user?.id ? "You" : isEmployee ? "Team member" : profiles[selectedPayment.recorded_by]?.full_name || profiles[selectedPayment.recorded_by]?.email },
          { label: "Recorded at", value: new Date(selectedPayment.created_at).toLocaleString("en-IN") },
        ]}
      />
      <DetailSection
        title="Linked enquiry and customer"
        fields={[
          { label: "Customer", value: enquiryForPayment(selectedPayment)?.customer_name },
          { label: "Company", value: enquiryForPayment(selectedPayment)?.company_name },
          { label: "Phone", value: enquiryForPayment(selectedPayment)?.phone },
          { label: "Product", value: enquiryForPayment(selectedPayment)?.product },
          { label: "Quantity", value: enquiryForPayment(selectedPayment)?.quantity },
          { label: "Enquiry status", value: enquiryForPayment(selectedPayment)?.status },
          { label: "Enquiry created", value: enquiryForPayment(selectedPayment)?.created_at
            ? new Date(enquiryForPayment(selectedPayment)?.created_at ?? "").toLocaleString("en-IN")
            : null },
        ]}
      />
    </RecordModal>
  );

  if (isEmployee) {
    return (
      <div className="admin-dashboard">
        <div className="dashboard-heading">
          <div>
            <p className="dashboard-eyebrow">BALA INDUSTRIES / MARKETING</p>
            <h1>Advance Payments</h1>
            <p className="mute">Record customer advances for accepted quotations.</p>
          </div>
          <button type="button" onClick={loadPayments} disabled={loading}>Refresh</button>
        </div>

        {error && <p className="enquiry-error">{error}</p>}
        {message && <p className="enquiry-message">{message}</p>}

        {selected && (
          <section className="enquiry-form-panel">
            <h2>Record Advance Payment</h2>
            <p>Customer: <strong>{selected.customer_name}</strong> · {selected.phone}</p>
            <form className="enquiry-form" onSubmit={recordPayment}>
              <label>Advance Amount *
                <input type="number" min="0.01" step="0.01" required value={form.amount}
                  onChange={e => setForm({ ...form, amount: e.target.value })} placeholder="Enter amount" />
              </label>
              <label>Payment Date *
                <input type="date" required max={today()} value={form.payment_date}
                  onChange={e => setForm({ ...form, payment_date: e.target.value })} />
              </label>
              <label className="enquiry-full-width">Transaction Reference *
                <input required value={form.transaction_reference}
                  onChange={e => setForm({ ...form, transaction_reference: e.target.value })}
                  placeholder="UPI / bank reference / transaction ID" />
              </label>
              <div className="enquiry-form-actions enquiry-full-width">
                <button type="button" className="enquiry-cancel" disabled={saving}
                  onClick={() => setSelected(null)}>Cancel</button>
                <button type="submit" disabled={saving}>{saving ? "Saving..." : "Record Payment & Complete Deal"}</button>
              </div>
            </form>
          </section>
        )}

        <section className="dashboard-panel">
          <div className="dashboard-panel-heading"><h2>Awaiting Advance Payment ({queue.length})</h2></div>
          {loading ? <p className="mute">Loading enquiries...</p> :
            queue.length === 0 ? <p className="mute">No enquiries are awaiting advance payment.</p> :
            <div className="enquiry-table-wrap">
              <table className="enquiry-table">
                <thead><tr><th>Customer</th><th>Phone</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>{queue.map(item => (
                  <tr key={item.id}>
                    <td><strong>{item.customer_name}</strong></td>
                    <td>{item.phone}</td>
                    <td>Awaiting Advance Payment</td>
                    <td><button type="button" onClick={() => {
                      setSelected(item);
                      setForm({ amount: "", payment_date: today(), transaction_reference: "" });
                    }}>Record Payment</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>}
        </section>
        <section className="dashboard-panel payment-register-panel">
          <div className="dashboard-panel-heading">
            <h2>My Recorded Advance Payments</h2>
          </div>
          {loading ? <p className="mute">Loading payment history...</p> :
            payments.length === 0 ? <p className="mute">No advance payments are recorded for your enquiries.</p> :
            <div className="enquiry-table-wrap">
              <table className="enquiry-table">
                <thead><tr><th>Customer</th><th>Enquiry Status</th><th>Payment Date</th><th>Transaction Reference</th><th>Payment Status</th></tr></thead>
                <tbody>{payments.map((payment) => (
                  <tr
                    key={payment.id}
                    className="record-clickable"
                    tabIndex={0}
                    role="button"
                    aria-label={`View advance payment details for ${enquiries[payment.enquiry_id]?.customer_name || "customer"}`}
                    onClick={() => setSelectedPayment(payment)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedPayment(payment);
                      }
                    }}
                  >
                    <td>{enquiries[payment.enquiry_id]?.customer_name || "Enquiry record"}</td>
                    <td>{enquiries[payment.enquiry_id]?.status || "—"}</td>
                    <td>{new Date(payment.payment_date + "T00:00:00").toLocaleDateString("en-IN")}</td>
                    <td>{payment.transaction_reference}</td>
                    <td><span className="payment-status">{paymentStatus(payment)}</span></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>}
        </section>
        {paymentModal}
      </div>
    );
  }

  const total = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);

  return (
    <div className="admin-dashboard">
      <div className="dashboard-heading">
        <div>
          <p className="dashboard-eyebrow">BALA INDUSTRIES / ADMIN</p>
          <h1>Advance Payments</h1>
          <p className="mute">Record advances, monitor transactions and track completed deals.</p>
        </div>
        <button type="button" onClick={loadPayments} disabled={loading}>Refresh</button>
      </div>

      {error && <p className="enquiry-error">{error}</p>}
      {message && <p className="enquiry-message">{message}</p>}

      {selected && (
        <section className="enquiry-form-panel">
          <h2>Record Advance Payment</h2>
          <p>Customer: <strong>{selected.customer_name}</strong> · {selected.phone}</p>
          <form className="enquiry-form" onSubmit={recordPayment}>
            <label>Advance Amount *
              <input type="number" min="0.01" step="0.01" required value={form.amount}
                onChange={e => setForm({ ...form, amount: e.target.value })} placeholder="Enter amount" />
            </label>
            <label>Payment Date *
              <input type="date" required max={today()} value={form.payment_date}
                onChange={e => setForm({ ...form, payment_date: e.target.value })} />
            </label>
            <label className="enquiry-full-width">Transaction Reference *
              <input required value={form.transaction_reference}
                onChange={e => setForm({ ...form, transaction_reference: e.target.value })}
                placeholder="UPI / bank reference / transaction ID" />
            </label>
            <div className="enquiry-form-actions enquiry-full-width">
              <button type="button" className="enquiry-cancel" disabled={saving}
                onClick={() => setSelected(null)}>Cancel</button>
              <button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Record Payment & Complete Deal"}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="dashboard-panel">
        <div className="dashboard-panel-heading">
          <h2>Awaiting Advance Payment ({queue.length})</h2>
        </div>
        {loading ? <p className="mute">Loading enquiries...</p> :
          queue.length === 0 ? <p className="mute">No enquiries are awaiting advance payment.</p> :
          <div className="enquiry-table-wrap">
            <table className="enquiry-table">
              <thead><tr><th>Customer</th><th>Phone</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>{queue.map(item => (
                <tr key={item.id}>
                  <td><strong>{item.customer_name}</strong></td>
                  <td>{item.phone}</td>
                  <td>Awaiting Advance Payment</td>
                  <td><button type="button" onClick={() => {
                    setSelected(item);
                    setForm({ amount: "", payment_date: today(), transaction_reference: "" });
                  }}>Record Payment</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>}
      </section>

      <div className="dashboard-stats payment-summary">
        <div className="dashboard-stat payment-stat">
          <p>Total Advance Payments</p><h2>{loading ? "..." : payments.length}</h2>
          <span>Recorded transactions</span>
        </div>
        <div className="dashboard-stat payment-stat">
          <p>Total Advance Amount</p><h2 className="payment-total-value">{loading ? "..." : money(total)}</h2>
          <span>Recorded advance value</span>
        </div>
      </div>

      <section className="dashboard-panel payment-register-panel">
        <div className="dashboard-panel-heading"><h2>Payment Register</h2></div>
        {loading ? <p className="mute">Loading payments...</p> :
          payments.length === 0 ? <p className="mute">No advance payments recorded.</p> :
          <div className="enquiry-table-wrap">
            <table className="enquiry-table">
              <thead><tr><th>Customer</th><th>Phone</th><th>Amount</th><th>Payment Date</th><th>Transaction Reference</th><th>Recorded By</th><th>Status</th></tr></thead>
              <tbody>{payments.map(payment => {
                const enquiry = enquiries[payment.enquiry_id];
                const employee = profiles[payment.recorded_by];
                return (
                  <tr
                    key={payment.id}
                    className="record-clickable"
                    tabIndex={0}
                    role="button"
                    aria-label={`View advance payment details for ${enquiry?.customer_name || "customer"}`}
                    onClick={() => setSelectedPayment(payment)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedPayment(payment);
                      }
                    }}
                  >
                    <td>{enquiry?.customer_name || "Enquiry record"}</td>
                    <td>{enquiry?.phone || "—"}</td>
                    <td><strong>{payment.amount === undefined ? "—" : money(Number(payment.amount))}</strong></td>
                    <td>{new Date(payment.payment_date + "T00:00:00").toLocaleDateString("en-IN")}</td>
                    <td>{payment.transaction_reference}</td>
                    <td>{employee?.full_name || employee?.email || "—"}</td>
                    <td><span className="payment-status">{paymentStatus(payment)}</span></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>}
        <p className="mute">Payment history is protected. Corrections must use an audited process.</p>
      </section>
      {paymentModal}
    </div>
  );
}
