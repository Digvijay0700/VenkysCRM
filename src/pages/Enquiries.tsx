import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useSearchParams, useNavigate } from "react-router-dom";
import { getSupabase, supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import RecordModal, { DetailSection } from "../components/RecordModal";

type HoldInfo = {
  id: string;
  enquiry_id: string;
  status: string;
  hold_until: string | null;
};

type Enquiry = {
  id: string;
  customer_id: string | null;
  assigned_to: string | null;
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
  updated_at: string;
  is_archived: boolean;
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
  "Waiting for Sales Quotation",
  "Quotation Received from Sales",
  "Quotation Sent to Customer",
  "Negotiation",
  "Follow-up",
  "Awaiting Advance Payment",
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

type EnquiryProduct = { id?: string; product_name: string; category: string; description: string; quantity: string; unit: string; requirements: string };
const blankProduct = (): EnquiryProduct => ({ product_name: "", category: "", description: "", quantity: "", unit: "", requirements: "" });

function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
}

export default function Enquiries() {
  const { user, role } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [products, setProducts] = useState<{
    id: string;
    name: string;
    category: string;
    unit: string;
    stock_quantity: number;
  }[]>([]);
  const [handedOverIds, setHandedOverIds] = useState<string[]>([]);
  const [paidEnquiryIds, setPaidEnquiryIds] = useState<string[]>([]);
  const [holdRecords, setHoldRecords] = useState<HoldInfo[]>([]);
  const [holdEnquiry, setHoldEnquiry] = useState<Enquiry | null>(null);
  const [holdReason, setHoldReason] = useState("");
  const [holdSaving, setHoldSaving] = useState(false);
  const [handoverNotes, setHandoverNotes] = useState("");
  const [handoverEnquiry, setHandoverEnquiry] = useState<Enquiry | null>(null);
  const [handoverSaving, setHandoverSaving] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [formProducts, setFormProducts] = useState<EnquiryProduct[]>([blankProduct()]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [savedEnquiry, setSavedEnquiry] = useState<{ enquiry_id:string; customer_id:string } | null>(null);
  const [savedCustomerName, setSavedCustomerName] = useState("");
  const [matchedCustomer, setMatchedCustomer] = useState<{customer_name:string;company_name:string|null}|null>(null);
  const [countdown, setCountdown] = useState(3);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [paymentEnquiry, setPaymentEnquiry] = useState<Enquiry | null>(null);
  const [paymentForm, setPaymentForm] = useState({
    amount: "",
    payment_date: "",
    transaction_reference: "",
  });
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [activeEmployees, setActiveEmployees] = useState<{
    id: string;
    full_name: string | null;
    email: string | null;
  }[]>([]);
  const [reassignEmployeeId, setReassignEmployeeId] = useState("");
  const [reassignSaving, setReassignSaving] = useState(false);

  useEffect(() => {
    if (role === "employee" && searchParams.get("new") === "1") {
      setShowForm(true);
      setSearchParams((current) => { const next = new URLSearchParams(current); next.delete("new"); return next; }, { replace: true });
    }
  }, [role, searchParams, setSearchParams]);

  useEffect(() => {
    const phone = normalizePhone(form.phone);
    if (!showForm || phone.length < 10) { setMatchedCustomer(null); return; }
    let active = true;
    void getSupabase().from("customers").select("customer_name,company_name,phone").then(({data}) => {
      if (!active) return;
      const match = data?.find((customer) => normalizePhone(customer.phone || "") === phone);
      setMatchedCustomer(match ? {customer_name:match.customer_name,company_name:match.company_name} : null);
    });
    return () => { active = false; };
  }, [form.phone, showForm]);

  useEffect(() => {
    if (!savedEnquiry) return;
    setCountdown(3);
    const timer = window.setInterval(() => setCountdown((n) => Math.max(0, n - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [savedEnquiry]);

  const [selectedEnquiry, setSelectedEnquiry] = useState<Enquiry | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<{
    customer_name: string;
    company_name: string | null;
    phone: string | null;
    email: string | null;
    location: string | null;
    address: string | null;
    notes: string | null;
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editingLead, setEditingLead] = useState(false);
  const [leadEditForm, setLeadEditForm] = useState({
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
  });
  const [editProducts, setEditProducts] = useState<EnquiryProduct[]>([blankProduct()]);

  const [outcomeDetails, setOutcomeDetails] = useState<{
    enquiry: Enquiry;
    lostReason: string;
    payments: {
      amount: number;
      payment_date: string;
      transaction_reference: string;
    }[];
  } | null>(null);
  const [outcomeLoading, setOutcomeLoading] = useState(false);
  const [closingLead, setClosingLead] = useState<Enquiry | null>(null);
  const [deletingEnquiry, setDeletingEnquiry] = useState<Enquiry | null>(null);
  const [closeNote, setCloseNote] = useState("");

  async function viewOutcome(item: Enquiry) {
    if (role !== "admin") return;

    setOutcomeLoading(true);
    setError("");

    const [followUps, payments] = await Promise.all([
      getSupabase().from("follow_ups")
        .select("customer_response, completed_at")
        .eq("enquiry_id", item.id)
        .eq("is_completed", true)
        .order("completed_at", { ascending: false }),
      getSupabase().rpc("admin_list_advance_payments", { p_enquiry_id: item.id }),
    ]);

    if (followUps.error || payments.error) {
      setError(followUps.error?.message || payments.error?.message || "Could not load enquiry details.");
      setOutcomeDetails(null);
    } else {
      const lostEntry = (followUps.data || []).find((f) =>
        (f.customer_response || "").startsWith("Rejected quotation — Lost")
      );
      const lostReason = (lostEntry?.customer_response || "")
        .replace(/^Rejected quotation — Lost\s*:?\s*/, "")
        .trim();

      setOutcomeDetails({
        enquiry: item,
        lostReason: lostReason || "No reason was recorded.",
        payments: (payments.data || []) as {
          amount: number;
          payment_date: string;
          transaction_reference: string;
        }[],
      });
    }

    setOutcomeLoading(false);
  }

  async function openLead(item: Enquiry) {
    setSelectedEnquiry(item);
    setSelectedCustomer(null);
    setEditingLead(false);
    setDetailLoading(true);
    setError("");

    if (item.customer_id) {
      const { data, error } = await supabase
        .from("customers")
        .select("customer_name, company_name, phone, email, location, address, notes")
        .eq("id", item.customer_id)
        .maybeSingle();

      if (error) {
        setError(`Could not load customer details: ${error.message}`);
      } else if (data) {
        setSelectedCustomer(data);
      }
    }

    setDetailLoading(false);
  }

  function startLeadEdit() {
    if (!selectedEnquiry || (role !== "admin" &&
      (role !== "employee" || selectedEnquiry.assigned_to !== user?.id))) return;

    setLeadEditForm({
      customer_name: selectedCustomer?.customer_name ?? selectedEnquiry.customer_name ?? "",
      company_name: selectedCustomer?.company_name ?? selectedEnquiry.company_name ?? "",
      phone: selectedCustomer?.phone ?? selectedEnquiry.phone ?? "",
      email: selectedCustomer?.email ?? selectedEnquiry.email ?? "",
      source: selectedEnquiry.source ?? "Direct Call",
      product: selectedEnquiry.product ?? "",
      quantity: selectedEnquiry.quantity ?? "",
      location: selectedCustomer?.location ?? selectedEnquiry.location ?? "",
      notes: selectedCustomer?.notes ?? selectedEnquiry.notes ?? "",
      follow_up_date: selectedEnquiry.follow_up_date ?? "",
    });
    void (async () => {
      const { data, error } = await getSupabase().from("enquiry_products").select("id, product_name, category, description, quantity, unit, requirements").eq("enquiry_id", selectedEnquiry.id).order("position");
      if (error) {
        setError(`Could not load enquiry products: ${error.message}`);
        return;
      }
      setEditProducts(data?.length ? data as EnquiryProduct[] : [{ ...blankProduct(), product_name: selectedEnquiry.product ?? "", quantity: selectedEnquiry.quantity ?? "" }]);
    })();
    setEditingLead(true);
    setError("");
    setMessage("");
  }

  async function saveLeadEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedEnquiry || !user || (role !== "admin" && role !== "employee")) return;

    if (role === "employee" && selectedEnquiry.assigned_to !== user.id) {
      setError("You can edit only enquiries assigned to your account.");
      return;
    }

    const cleanProducts = editProducts.map((product) => ({
      product_name: product.product_name.trim(),
      category: product.category.trim(),
      description: product.description.trim(),
      quantity: product.quantity.trim(),
      unit: product.unit.trim(),
      requirements: product.requirements.trim(),
    }));
    if (!cleanProducts.length || cleanProducts.some((product) => !product.product_name)) {
      setError("Enter a product name for every product row.");
      return;
    }

    const values = {
      customer_name: leadEditForm.customer_name.trim(),
      company_name: leadEditForm.company_name.trim() || null,
      phone: leadEditForm.phone.trim(),
      email: leadEditForm.email.trim() || null,
      source: leadEditForm.source,
      product: cleanProducts[0].product_name,
      quantity: cleanProducts[0].quantity || null,
      location: leadEditForm.location.trim() || null,
      notes: leadEditForm.notes.trim() || null,
      follow_up_date: leadEditForm.follow_up_date || null,
    };

    if (!values.customer_name || !values.phone) {
      setError("Customer name and phone number are required.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    if (selectedEnquiry.customer_id) {
      const { error: customerError } = await supabase
        .from("customers")
        .update({
          customer_name: values.customer_name,
          company_name: values.company_name,
          phone: values.phone,
          email: values.email,
          location: values.location,
          notes: values.notes,
          updated_at: new Date().toISOString(),
        })
        .eq("id", selectedEnquiry.customer_id);

      if (customerError) {
        setError(`Customer update failed: ${customerError.message}`);
        setSaving(false);
        return;
      }
    }

    const { product: firstProduct, quantity: firstQuantity, ...enquiryValues } = values;
    const { data: updated, error: enquiryError } = await supabase
      .from("enquiries")
      .update({
        ...enquiryValues,
        updated_at: new Date().toISOString(),
      })
      .eq("id", selectedEnquiry.id)
      .select("*")
      .maybeSingle();

    if (enquiryError || !updated) {
      setError(enquiryError?.message || "Enquiry was not updated. Check that it is assigned to your account.");
      setSaving(false);
      return;
    }

    const { error: productsError } = await getSupabase().rpc("replace_enquiry_products", {
      p_enquiry_id: selectedEnquiry.id,
      p_products: cleanProducts,
    });
    if (productsError) {
      setError(`Customer/enquiry details were saved, but products were not changed. Existing product data was preserved: ${productsError.message}`);
      setSaving(false);
      return;
    }

    setSelectedEnquiry({
      ...(updated as Enquiry),
      product: firstProduct,
      quantity: firstQuantity,
    });
    setSelectedCustomer({
      customer_name: values.customer_name,
      company_name: values.company_name,
      phone: values.phone,
      email: values.email,
      location: values.location,
      address: selectedCustomer?.address ?? null,
      notes: values.notes,
    });
    setEditingLead(false);
    await loadEnquiries();
    setMessage("Customer and enquiry details updated successfully.");
    setSaving(false);
  }

  async function loadActiveEmployees() {
    if (role !== "admin") return;

    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .eq("role", "employee")
      .eq("is_active", true)
      .order("full_name", { ascending: true });

    if (error) {
      setError(`Could not load active employees: ${error.message}`);
      return;
    }

    setActiveEmployees(data ?? []);
  }

  async function handleReassignEnquiry() {
    if (role !== "admin" || !selectedEnquiry || !reassignEmployeeId) return;

    if (selectedEnquiry.assigned_to === reassignEmployeeId) {
      setError("This enquiry is already assigned to that employee.");
      return;
    }

    const employee = activeEmployees.find(x => x.id === reassignEmployeeId);
    const employeeName = employee?.full_name || employee?.email || "selected employee";

    if (!window.confirm(
      `Reassign ${selectedEnquiry.customer_name} to ${employeeName}?`
    )) return;

    setReassignSaving(true);
    setError("");
    setMessage("");

    const { error } = await getSupabase().rpc("admin_reassign_enquiry", {
      p_enquiry_id: selectedEnquiry.id,
      p_new_employee_id: reassignEmployeeId,
      p_reason: "Reassigned by Admin from Enquiries",
    });

    if (error) {
      setError(`Reassignment failed: ${error.message}`);
    } else {
      setSelectedEnquiry({
        ...selectedEnquiry,
        assigned_to: reassignEmployeeId,
      });
      setReassignEmployeeId("");
      setMessage(`Enquiry reassigned to ${employeeName}.`);
      await loadEnquiries();
    }

    setReassignSaving(false);
  }

  async function handleArchiveEnquiry(item: Enquiry) {
    if (role !== "admin") return;

    const restoring = showArchived;
    const action = restoring ? "restore" : "archive";

    if (!window.confirm(
      `${restoring ? "Restore" : "Archive"} the enquiry for ${item.customer_name}? ${
        restoring
          ? "It will return to Active Enquiries."
          : "Its quotations, follow-ups and payment history will be preserved."
      }`
    )) return;

    setSaving(true);
    setError("");
    setMessage("");

    const { error } = await supabase
      .from("enquiries")
      .update({ is_archived: !restoring })
      .eq("id", item.id);

    if (error) {
      setError(`Could not ${action} enquiry: ${error.message}`);
    } else {
      setSelectedEnquiry(null);
      setSelectedCustomer(null);
      setEditingLead(false);
      setMessage(
        restoring
          ? `Enquiry for ${item.customer_name} restored to Active Enquiries.`
          : `Enquiry for ${item.customer_name} archived. Its history is preserved.`
      );
      await loadEnquiries();
    }

    setSaving(false);
  }

  async function confirmCloseLead(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!closingLead || !closeNote.trim() || (role !== "admin" && role !== "employee")) return;

    setSaving(true);
    setError("");
    setMessage("");
    const note = `Closed: ${closeNote.trim()}`;
    const employeeCanClose = role === "employee" && closingLead.assigned_to === user?.id;
    if (role === "employee" && !employeeCanClose) {
      setError("You can close only enquiries assigned to your account.");
      setSaving(false);
      return;
    }
    const { error } = await supabase.from("enquiries")
      .update({ ...(role === "admin" ? { is_archived: true } : { status: "Lost" }), notes: [closingLead.notes?.trim(), note].filter(Boolean).join("\n\n") })
      .eq("id", closingLead.id);

    if (error) {
      setError(`Could not close enquiry: ${error.message}`);
    } else {
      setClosingLead(null);
      setCloseNote("");
      setSelectedEnquiry(null);
      setSelectedCustomer(null);
      setEditingLead(false);
      setMessage(role === "admin"
        ? `Enquiry for ${closingLead.customer_name} closed and archived.`
        : `Enquiry for ${closingLead.customer_name} marked Lost.`);
      await loadEnquiries();
    }
    setSaving(false);
  }

  function requestEnquiryDelete(item: Enquiry) {
    if (role !== "admin") return;
    setSelectedEnquiry(null);
    setSelectedCustomer(null);
    setEditingLead(false);
    setDeletingEnquiry(item);
    setError("");
  }

  async function permanentlyDeleteEnquiry() {
    if (role !== "admin" || !deletingEnquiry) return;
    setSaving(true);
    setError("");
    setMessage("");
    const { error } = await getSupabase().rpc("admin_delete_enquiry", {
      p_enquiry_id: deletingEnquiry.id,
    });
    if (error) {
      setError(`Could not permanently delete lead: ${error.message}`);
    } else {
      setMessage(`Lead for ${deletingEnquiry.customer_name} and its related records were permanently deleted.`);
      setDeletingEnquiry(null);
      await loadEnquiries();
    }
    setSaving(false);
  }

  async function loadProducts() {
    const { data, error } = await supabase
      .from("products")
      .select("id, name, category, unit, stock_quantity")
      .eq("is_active", true)
      .order("category", { ascending: true })
      .order("name", { ascending: true });

    if (error) {
      setError(`Could not load product catalogue: ${error.message}`);
      return;
    }

    setProducts((data ?? []) as {
      id: string;
      name: string;
      category: string;
      unit: string;
      stock_quantity: number;
    }[]);
  }

  async function loadEnquiries() {
    setLoading(true);
    setError("");

    let enquiryQuery = supabase
      .from("enquiries")
      .select("*")
      .eq("is_archived", role === "admin" ? showArchived : false)
      .order("created_at", { ascending: false });
    if (role === "employee" && user?.id) {
      enquiryQuery = enquiryQuery.eq("assigned_to", user.id);
    }
    const { data, error } = await enquiryQuery;

    if (error) {
      setError(error.message);
    } else {
      setEnquiries((data ?? []) as Enquiry[]);
      const wonEnquiryIds = (data ?? [])
        .filter((item) => item.status === "Won")
        .map((item) => item.id);

      const { data: handovers, error: handoverError } = await supabase
        .from("sales_handovers")
        .select("enquiry_id");

      if (handoverError) {
        setError(handoverError.message);
      } else {
        setHandedOverIds((handovers ?? []).map((item) => item.enquiry_id));
      }

      if (role === "employee" && wonEnquiryIds.length > 0) {
        const { data: payments, error: paymentError } = await supabase
          .from("advance_payments")
          .select("enquiry_id")
          .in("enquiry_id", wonEnquiryIds);
        if (paymentError) {
          setError(`Could not verify advance payments: ${paymentError.message}`);
          setPaidEnquiryIds([]);
        } else {
          setPaidEnquiryIds([...new Set((payments ?? []).map((item) => item.enquiry_id))]);
        }
      } else {
        setPaidEnquiryIds([]);
      }

      const { data: holds, error: holdError } = await supabase
        .from("hold_requests")
        .select("id, enquiry_id, status, hold_until")
        .order("requested_at", { ascending: false });
      if (holdError) setError(holdError.message);
      else setHoldRecords((holds ?? []) as HoldInfo[]);
    }

    setLoading(false);
  }

  useEffect(() => {
    loadEnquiries();
    loadProducts();
    loadActiveEmployees();
  }, [showArchived]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    const phone = form.phone.trim();
    if (!user) {
      setError("Your session could not be verified. Please log in again.");
      setSaving(false);
      return;
    }
    const { data, error: transactionError } = await getSupabase().rpc(
      "create_customer_enquiry",
      {
        p_customer_name: form.customer_name.trim(),
        p_company_name: form.company_name.trim() || null,
        p_phone: phone,
        p_email: form.email.trim() || null,
        p_location: form.location.trim() || null,
        p_source: form.source,
        p_notes: form.notes.trim() || null,
        p_follow_up_date: form.follow_up_date || null,
      }
    );

    if (transactionError || !data?.enquiry_id) {
      setError(`Enquiry was not saved: ${transactionError?.message || "Unknown error"}`);
      setSaving(false);
      return;
    }

    setSavedCustomerName([form.customer_name.trim(),form.company_name.trim()].filter(Boolean).join(", "));
    setForm(initialForm);
    setShowForm(false);
    setSavedEnquiry(data);

    setSaving(false);
  }

  async function handleRecordAdvancePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentEnquiry) return;

    const amount = Number(paymentForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter a valid advance payment amount.");
      return;
    }

    if (!paymentForm.payment_date || !paymentForm.transaction_reference.trim()) {
      setError("Enter the payment date and transaction reference.");
      return;
    }

    setPaymentSaving(true);
    setError("");
    setMessage("");

    const { error: transactionError } = await getSupabase().rpc(
      "record_advance_payment_and_win",
      {
        p_enquiry_id: paymentEnquiry.id,
        p_amount: amount,
        p_payment_date: paymentForm.payment_date,
        p_transaction_reference: paymentForm.transaction_reference.trim(),
      }
    );

    if (transactionError) {
      setError(transactionError.message);
      setPaymentSaving(false);
      return;
    }

    setPaymentEnquiry(null);
    setPaymentForm({ amount: "", payment_date: "", transaction_reference: "" });
    await Promise.all([loadEnquiries(), loadProducts()]);
    setMessage("Advance payment recorded. Stock deducted once, enquiry marked Won and handed over to Sales.");
    setPaymentSaving(false);
  }

  async function handleSalesHandover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!handoverEnquiry || !user || role !== "employee" || handoverSaving) return;
    if (
      handoverEnquiry.status !== "Won" ||
      handoverEnquiry.assigned_to !== user.id ||
      handedOverIds.includes(handoverEnquiry.id)
    ) {
      setError("Only an unhanded-over Won enquiry assigned to you can be handed over.");
      return;
    }

    setHandoverSaving(true);
    setError("");
    setMessage("");

    const { error } = await getSupabase().from("sales_handovers").insert({
      enquiry_id: handoverEnquiry.id,
      handed_over_by: user.id,
      notes: handoverNotes.trim() || null,
    });

    if (error) {
      setError(error.message);
    } else {
      setMessage("Enquiry successfully handed over to Sales.");
      setHandoverEnquiry(null);
      setHandoverNotes("");
      await loadEnquiries();
    }

    setHandoverSaving(false);
  }

  async function handleHoldRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!holdEnquiry || !user || role !== "employee") return;
    setHoldSaving(true);
    setError("");
    setMessage("");
    const { error } = await getSupabase().from("hold_requests").insert({
      enquiry_id: holdEnquiry.id,
      requested_by: user.id,
      reason: holdReason.trim(),
    });
    if (error) setError(error.message);
    else {
      setMessage("Hold request sent to Admin. Follow-ups remain active until approval.");
      setHoldEnquiry(null);
      setHoldReason("");
      await loadEnquiries();
    }
    setHoldSaving(false);
  }

  const holdFor = (id: string) => holdRecords.find(x => x.enquiry_id === id &&
    (x.status === "Pending" || (x.status === "Approved" && x.hold_until && new Date(x.hold_until) > new Date())));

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
        {role === "employee" && <button onClick={() => setShowForm(!showForm)}>
          {showForm ? "Close Form" : "+ Add Enquiry"}
        </button>}
      </div>

      {message && <div className="enquiry-message">{message}</div>}
      {error && <div className="enquiry-error">{error}</div>}

      {handoverEnquiry && (
        <section className="enquiry-form-panel">
          <h2>Hand Over to Sales</h2>
          <p>Confirm the handover of this Won enquiry. A recorded advance payment is required.</p>
          <p>
            Customer: <strong>{handoverEnquiry.customer_name}</strong>
          </p>
          <p>Product: {handoverEnquiry.product || "—"}</p>
          <form onSubmit={handleSalesHandover} className="enquiry-form">
            <label className="enquiry-full-width">
              Handover Notes (Optional)
              <textarea
                rows={3}
                value={handoverNotes}
                onChange={(e) => setHandoverNotes(e.target.value)}
                placeholder="Add any important information for Sales"
              />
            </label>
            <div className="enquiry-form-actions enquiry-full-width">
              <button
                type="button"
                className="enquiry-cancel"
                disabled={handoverSaving}
                onClick={() => setHandoverEnquiry(null)}
              >
                Cancel
              </button>
              <button type="submit" disabled={handoverSaving}>
                {handoverSaving ? "Saving..." : "Confirm Handover"}
              </button>
            </div>
          </form>
        </section>
      )}

      {holdEnquiry && (
        <section className="enquiry-form-panel">
          <h2>Request Hold</h2>
          <p>Customer: <strong>{holdEnquiry.customer_name}</strong></p>
          <p>Admin approval is required. Follow-ups continue until approval.</p>
          <form className="enquiry-form" onSubmit={handleHoldRequest}>
            <label className="enquiry-full-width">
              Reason for Hold *
              <textarea required minLength={3} rows={3} value={holdReason}
                onChange={e => setHoldReason(e.target.value)}
                placeholder="Explain why this enquiry needs a temporary Hold" />
            </label>
            <div className="enquiry-form-actions enquiry-full-width">
              <button type="button" className="enquiry-cancel" onClick={() => setHoldEnquiry(null)}>Cancel</button>
              <button type="submit" disabled={holdSaving}>{holdSaving ? "Sending..." : "Send Hold Request"}</button>
            </div>
          </form>
        </section>
      )}

      {paymentEnquiry && (
        <section className="enquiry-form-panel">
          <h2>Record Advance Payment</h2>
          <p>
            Customer: <strong>{paymentEnquiry.customer_name}</strong>
          </p>
          <form onSubmit={handleRecordAdvancePayment} className="enquiry-form">
            <label>
              Advance Amount *
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={paymentForm.amount}
                onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                placeholder="Enter amount"
              />
            </label>
            <label>
              Payment Date *
              <input
                type="date"
                required
                value={paymentForm.payment_date}
                onChange={(e) => setPaymentForm({ ...paymentForm, payment_date: e.target.value })}
              />
            </label>
            <label className="enquiry-full-width">
              Transaction Reference *
              <input
                required
                value={paymentForm.transaction_reference}
                onChange={(e) => setPaymentForm({ ...paymentForm, transaction_reference: e.target.value })}
                placeholder="UPI / bank reference / transaction ID"
              />
            </label>
            <div className="enquiry-form-actions enquiry-full-width">
              <button
                type="button"
                className="enquiry-cancel"
                disabled={paymentSaving}
                onClick={() => setPaymentEnquiry(null)}
              >
                Cancel
              </button>
              <button type="submit" disabled={paymentSaving}>
                {paymentSaving ? "Saving..." : "Record Payment & Mark Won"}
              </button>
            </div>
          </form>
        </section>
      )}

      {showForm && role === "employee" && createPortal((
        <div className="quick-enquiry-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false); }}>
          <section className="quick-enquiry-dialog" role="dialog" aria-modal="true" aria-labelledby="quick-enquiry-title">
            <button className="quick-enquiry-close" aria-label="Close" onClick={() => setShowForm(false)}>×</button>
            <h2 id="quick-enquiry-title">New customer enquiry</h2>
            <form onSubmit={handleSubmit} className="quick-enquiry-form">
              <label>Customer name *<input autoFocus required value={form.customer_name} onChange={e=>setForm({...form,customer_name:e.target.value})}/></label>
              <label>Company name<input value={form.company_name} onChange={e=>setForm({...form,company_name:e.target.value})}/></label>
              <label>Phone *<input required type="tel" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></label>
              {matchedCustomer&&<p className="quick-enquiry-wide">Existing customer found: {matchedCustomer.customer_name}{matchedCustomer.company_name?`, ${matchedCustomer.company_name}`:""}. Saving adds a new enquiry to them.</p>}
              <label>Email<input type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label>
              <label>Enquiry source *<select value={form.source} onChange={e=>setForm({...form,source:e.target.value})}>{sources.map(source=><option key={source}>{source}</option>)}</select></label>
              <label>Location<input placeholder="City / area" value={form.location} onChange={e=>setForm({...form,location:e.target.value})}/></label>
              <label>Next follow-up date<input type="date" value={form.follow_up_date} onChange={e=>setForm({...form,follow_up_date:e.target.value})}/></label>
              <label className="quick-enquiry-wide">Notes<textarea rows={3} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></label>
              {error&&<p className="enquiry-error quick-enquiry-wide">{error}</p>}
              <div className="quick-enquiry-actions quick-enquiry-wide"><button type="button" className="enquiry-cancel" onClick={()=>setShowForm(false)}>Cancel</button><button type="submit" disabled={saving}>{saving?"Saving…":"Save customer"}</button></div>
            </form>
          </section>
        </div>
      ), document.body)}
      {savedEnquiry && createPortal(<div className="quick-enquiry-backdrop"><section className="quick-enquiry-dialog" role="dialog" aria-modal="true" aria-labelledby="saved-title"><h2 id="saved-title">✓ Customer saved</h2><p>{savedCustomerName}</p><p>Create and send a quotation now?</p><p aria-live="polite">{countdown>0?`Choose in ${countdown}…`:"You can choose now."}</p><div className="quick-enquiry-actions"><button disabled={countdown>0} onClick={()=>{const id=savedEnquiry.enquiry_id;setSavedEnquiry(null);navigate(`/employee/quotations/new?enquiry=${id}`);}}>Yes, create quotation</button><button disabled={countdown>0} onClick={()=>{setSavedEnquiry(null);setMessage("Enquiry saved");void loadEnquiries();}}>Skip for now</button></div></section></div>, document.body)}

      {selectedEnquiry && (
        <RecordModal
          title={selectedEnquiry.customer_name}
          status={selectedEnquiry.status}
          onClose={() => { setSelectedEnquiry(null); setSelectedCustomer(null); setEditingLead(false); }}
        >
          <div className="record-detail-actions enquiry-detail-actions">
              {((role === "admin" && !selectedEnquiry.is_archived) ||
                (role === "employee" && selectedEnquiry.assigned_to === user?.id)) && !editingLead && (
                <button type="button" className="btn-primary" onClick={startLeadEdit}>Edit Details</button>
              )}
              {role === "admin" && !editingLead && (
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={saving || reassignSaving}
                  onClick={() => void handleArchiveEnquiry(selectedEnquiry)}
                >
                  {showArchived ? "Restore Enquiry" : "Archive Enquiry"}
                </button>
              )}
              {role === "admin" && !editingLead && (
                <button type="button" className="customer-delete-btn" onClick={() => requestEnquiryDelete(selectedEnquiry)}>Delete lead permanently</button>
              )}
              {role === "employee" &&
                selectedEnquiry.assigned_to === user?.id &&
                selectedEnquiry.status === "Won" &&
                paidEnquiryIds.includes(selectedEnquiry.id) &&
                !handedOverIds.includes(selectedEnquiry.id) &&
                !editingLead &&
                !detailLoading && (
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={handoverSaving}
                    onClick={() => {
                      setHandoverNotes("");
                      setHandoverEnquiry(selectedEnquiry);
                      setSelectedEnquiry(null);
                      setSelectedCustomer(null);
                    }}
                  >
                    Hand Over to Sales
                  </button>
                )}
          </div>

          {detailLoading ? (
            <p className="mute">Loading customer details...</p>
          ) : editingLead ? (
            <form className="enquiry-form" onSubmit={saveLeadEdit}>
              <label>Customer Name *
                <input required value={leadEditForm.customer_name}
                  onChange={e => setLeadEditForm({ ...leadEditForm, customer_name: e.target.value })} />
              </label>
              <label>Company Name
                <input value={leadEditForm.company_name}
                  onChange={e => setLeadEditForm({ ...leadEditForm, company_name: e.target.value })} />
              </label>
              <label>Phone Number *
                <input required value={leadEditForm.phone}
                  onChange={e => setLeadEditForm({ ...leadEditForm, phone: e.target.value })} />
              </label>
              <label>Email
                <input type="email" value={leadEditForm.email}
                  onChange={e => setLeadEditForm({ ...leadEditForm, email: e.target.value })} />
              </label>
              <label>Enquiry Source
                <select value={leadEditForm.source}
                  onChange={e => setLeadEditForm({ ...leadEditForm, source: e.target.value })}>
                  {sources.map(source => <option key={source}>{source}</option>)}
                </select>
              </label>
              <div className="product-list enquiry-full-width">
                <div className="product-list-heading">
                  <h3>Products *</h3>
                  <button type="button" className="btn-secondary" onClick={() =>
                    setEditProducts((current) => [...current, blankProduct()])
                  }>+ Add Product</button>
                </div>
                {editProducts.map((product, index) => (
                  <div className="product-row" key={product.id || `edit-product-${index}`}>
                    <label>Product category/name *
                      <input required value={product.product_name}
                        onChange={(event) => setEditProducts((current) => current.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, product_name: event.target.value } : row
                        ))} />
                    </label>
                    <label>Category
                      <input value={product.category}
                        onChange={(event) => setEditProducts((current) => current.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, category: event.target.value } : row
                        ))} />
                    </label>
                    <label>Description/specifications
                      <textarea rows={2} value={product.description}
                        onChange={(event) => setEditProducts((current) => current.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, description: event.target.value } : row
                        ))} />
                    </label>
                    <label>Quantity *
                      <input required value={product.quantity}
                        onChange={(event) => setEditProducts((current) => current.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, quantity: event.target.value } : row
                        ))} />
                    </label>
                    <label>Unit
                      <input value={product.unit}
                        onChange={(event) => setEditProducts((current) => current.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, unit: event.target.value } : row
                        ))} />
                    </label>
                    <label className="product-row-requirements">Requirements
                      <textarea rows={2} value={product.requirements}
                        onChange={(event) => setEditProducts((current) => current.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, requirements: event.target.value } : row
                        ))} />
                    </label>
                    {editProducts.length > 1 && (
                      <button type="button" className="btn-secondary product-remove"
                        onClick={() => setEditProducts((current) => current.filter((_, rowIndex) => rowIndex !== index))}>
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <label>Location
                <input value={leadEditForm.location}
                  onChange={e => setLeadEditForm({ ...leadEditForm, location: e.target.value })} />
              </label>
              <label>Follow-up Date
                <input type="date" value={leadEditForm.follow_up_date}
                  onChange={e => setLeadEditForm({ ...leadEditForm, follow_up_date: e.target.value })} />
              </label>
              <label className="enquiry-full-width">Notes
                <textarea rows={3} value={leadEditForm.notes}
                  onChange={e => setLeadEditForm({ ...leadEditForm, notes: e.target.value })} />
              </label>
              <div className="enquiry-form-actions enquiry-full-width">
                <button type="button" className="enquiry-cancel"
                  disabled={saving} onClick={() => setEditingLead(false)}>Cancel</button>
                <button type="submit" disabled={saving}>
                  {saving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          ) : (
            <>
              {role === "admin" && (
                <DetailSection
                  title="Assignment management"
                  fields={[{
                    label: "Current owner",
                    value: activeEmployees.find(x => x.id === selectedEnquiry.assigned_to)?.full_name ||
                      activeEmployees.find(x => x.id === selectedEnquiry.assigned_to)?.email ||
                      "Unassigned / inactive employee",
                  }]}
                >
                  <div className="enquiry-form">
                    <label>
                      Reassign to active employee
                      <select
                        value={reassignEmployeeId}
                        onChange={e => setReassignEmployeeId(e.target.value)}
                      >
                        <option value="">Select employee</option>
                        {activeEmployees.map(employee => (
                          <option key={employee.id} value={employee.id}>
                            {employee.full_name || employee.email}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="enquiry-form-actions enquiry-full-width">
                      <button
                        type="button"
                        disabled={!reassignEmployeeId || reassignSaving || saving}
                        onClick={() => void handleReassignEnquiry()}
                      >
                        {reassignSaving ? "Reassigning..." : "Confirm Reassignment"}
                      </button>
                    </div>
                  </div>
                </DetailSection>
              )}

              <DetailSection
                title="Customer information"
                fields={[
                  { label: "Customer", value: selectedCustomer?.customer_name ?? selectedEnquiry.customer_name },
                  { label: "Company", value: selectedCustomer?.company_name ?? selectedEnquiry.company_name },
                  { label: "Phone", value: selectedCustomer?.phone ?? selectedEnquiry.phone },
                  { label: "Email", value: selectedCustomer?.email ?? selectedEnquiry.email },
                  { label: "Location", value: selectedCustomer?.location ?? selectedEnquiry.location },
                  { label: "Address", value: selectedCustomer?.address },
                  { label: "Customer notes", value: selectedCustomer?.notes },
                ]}
              />
              <DetailSection
                title="Enquiry information"
                fields={[
                  { label: "Product", value: selectedEnquiry.product },
                  { label: "Quantity", value: selectedEnquiry.quantity },
                  { label: "Source", value: selectedEnquiry.source },
                  { label: "Assigned employee", value: role === "employee" && selectedEnquiry.assigned_to === user?.id
                    ? "You"
                    : activeEmployees.find(x => x.id === selectedEnquiry.assigned_to)?.full_name ||
                      activeEmployees.find(x => x.id === selectedEnquiry.assigned_to)?.email || null },
                  { label: "Location", value: selectedEnquiry.location },
                  { label: "Follow-up date", value: selectedEnquiry.follow_up_date },
                  { label: "Created", value: new Date(selectedEnquiry.created_at).toLocaleString("en-IN") },
                  { label: "Last updated", value: selectedEnquiry.updated_at ? new Date(selectedEnquiry.updated_at).toLocaleString("en-IN") : null },
                  { label: "Enquiry notes", value: selectedEnquiry.notes },
                ]}
              />
              {role === "employee" && selectedEnquiry.assigned_to !== user?.id && (
                <p className="mute">This enquiry is not assigned to your account, so editing is unavailable.</p>
              )}
            </>
          )}
        </RecordModal>
      )}

      {outcomeDetails && role === "admin" && (
        <section className="enquiry-form-panel">
          <div className="dashboard-panel-heading">
            <h2>{outcomeDetails.enquiry.customer_name} — {outcomeDetails.enquiry.status}</h2>
            <button type="button" className="btn-secondary"
              onClick={() => setOutcomeDetails(null)}>Close</button>
          </div>

          <p>Product: {outcomeDetails.enquiry.product || "—"}</p>

          {outcomeDetails.enquiry.status === "Lost" && (
            <div>
              <h3>Reason for Lost</h3>
              <p>{outcomeDetails.lostReason}</p>
            </div>
          )}

          {outcomeDetails.enquiry.status === "Won" && (
            <div>
              <h3>Advance Payment Records</h3>
              {outcomeDetails.payments.length === 0 ? (
                <p>No advance payment record found.</p>
              ) : (
                <div className="enquiry-table-wrap">
                  <table className="enquiry-table">
                    <thead>
                      <tr><th>Amount</th><th>Payment Date</th><th>Transaction Reference</th></tr>
                    </thead>
                    <tbody>
                      {outcomeDetails.payments.map((payment, index) => (
                        <tr key={`${payment.transaction_reference}-${index}`}>
                          <td>₹{Number(payment.amount).toLocaleString("en-IN")}</td>
                          <td>{new Date(payment.payment_date).toLocaleDateString("en-IN")}</td>
                          <td>{payment.transaction_reference}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {outcomeLoading && <p className="mute">Loading outcome details...</p>}

      <section className="enquiry-list-panel">
        <div className="enquiry-toolbar">
          {role === "admin" && (
            <div>
              <button
                type="button"
                className={!showArchived ? "" : "btn-secondary"}
                aria-pressed={!showArchived}
                onClick={() => {
                  setSelectedEnquiry(null);
                  setSelectedCustomer(null);
                  setEditingLead(false);
                  setShowArchived(false);
                }}
              >
                Active Enquiries
              </button>
              <button
                type="button"
                className={showArchived ? "" : "btn-secondary"}
                aria-pressed={showArchived}
                onClick={() => {
                  setSelectedEnquiry(null);
                  setSelectedCustomer(null);
                  setEditingLead(false);
                  setShowArchived(true);
                }}
              >
                Archived Enquiries
              </button>
            </div>
          )}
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
            <h3>{showArchived ? "No archived enquiries" : "No enquiries found"}</h3>
            <p>{showArchived
              ? "Archived enquiries will appear here. You can restore them at any time."
              : "Add an enquiry to start building your customer pipeline."}</p>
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
                  {(role === "admin" || role === "employee") && !showArchived && <th>Close lead</th>}
                  {role === "admin" && <th>Delete</th>}
                </tr>
              </thead>
              <tbody>
                {filteredEnquiries.map((item) => (
                  <tr key={item.id} onClick={() => void openLead(item)} style={{ cursor: "pointer" }}>
                    <td>
                      <strong>{item.customer_name}</strong>
                      <small>{item.company_name || item.email || "—"}</small>
                    </td>
                    <td>{item.phone}</td>
                    <td>{item.source}</td>
                    <td>{item.product || "—"}</td>
                    <td>{new Date(item.created_at).toLocaleDateString("en-IN")}</td>
                    <td>
                      <strong className="enquiry-status-label">{item.status}</strong>
                      {role === "admin" && ["Won", "Lost"].includes(item.status) && (
                        <button type="button" className="btn-secondary"
                          onClick={(event) => { event.stopPropagation(); void viewOutcome(item); }}>
                          View {item.status} Details
                        </button>
                      )}
                      {role === "employee" && item.status === "Awaiting Advance Payment" && (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setPaymentEnquiry(item);
                            setPaymentForm({
                              amount: "",
                              payment_date: "",
                              transaction_reference: "",
                            });
                          }}
                        >
                          Record Advance
                        </button>
                      )}
                    </td>
                    {(role === "admin" || role === "employee") && !showArchived && <td>{!item.is_archived && !["Won", "Lost"].includes(item.status) && <button type="button" className="btn-secondary" onClick={(event) => { event.stopPropagation(); setCloseNote(""); setClosingLead(item); }}>Close lead</button>}{role === "employee" && item.assigned_to !== user?.id && <small>Assigned to another employee</small>}</td>}
                    {role === "admin" && <td><button type="button" className="customer-delete-btn" onClick={(event) => { event.stopPropagation(); requestEnquiryDelete(item); }}>Delete permanently</button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {closingLead && createPortal(
        <div className="quick-enquiry-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setClosingLead(null); }}>
          <section className="quick-enquiry-dialog" role="dialog" aria-modal="true" aria-labelledby="close-lead-title">
            <button className="quick-enquiry-close" aria-label="Close dialog" onClick={() => setClosingLead(null)}>×</button>
            <h2 id="close-lead-title">Close lead</h2>
            <p>{role === "admin" ? <>Close the enquiry for <strong>{closingLead.customer_name}</strong>? Its history will be preserved in Archived Enquiries.</> : <>Mark <strong>{closingLead.customer_name}</strong> as Lost? The enquiry remains in the records with its history.</>}</p>
            <form className="quick-enquiry-form" onSubmit={confirmCloseLead}>
              <label className="quick-enquiry-wide">Closure note *<textarea required rows={3} value={closeNote} onChange={(event) => setCloseNote(event.target.value)} placeholder="Enter why this lead is being closed" /></label>
              {error && <p className="enquiry-error quick-enquiry-wide">{error}</p>}
              <div className="quick-enquiry-actions quick-enquiry-wide"><button type="button" className="enquiry-cancel" onClick={() => setClosingLead(null)}>Cancel</button><button type="submit" disabled={saving || !closeNote.trim()}>{saving ? "Closing…" : role === "admin" ? "Confirm close" : "Mark Lost"}</button></div>
            </form>
          </section>
        </div>, document.body
      )}
      {deletingEnquiry && role === "admin" && createPortal(
        <div className="quick-enquiry-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setDeletingEnquiry(null); }}>
          <section className="quick-enquiry-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-enquiry-title">
            <button className="quick-enquiry-close" aria-label="Close dialog" disabled={saving} onClick={() => setDeletingEnquiry(null)}>×</button>
            <h2 id="delete-enquiry-title">Delete lead permanently?</h2>
            <p>This permanently deletes the lead for <strong>{deletingEnquiry.customer_name}</strong> and its related follow-ups, quotations, payments, Sales requests, notifications, assignment history, and activity logs. The customer record itself will remain.</p>
            {error && <p className="enquiry-error">{error}</p>}
            <div className="quick-enquiry-actions"><button type="button" className="enquiry-cancel" disabled={saving} onClick={() => setDeletingEnquiry(null)}>Cancel</button><button type="button" className="customer-delete-btn" disabled={saving} onClick={() => void permanentlyDeleteEnquiry()}>{saving ? "Deleting…" : "Delete lead permanently"}</button></div>
          </section>
        </div>, document.body
      )}
    </div>
  );
}
