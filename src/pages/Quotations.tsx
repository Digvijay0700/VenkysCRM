import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";
import { getSupabase, supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import RecordModal, { DetailSection } from "../components/RecordModal";
import "./QuotationRequestPrint.css";

type Enquiry = {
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
  follow_up_date: string | null;
  notes: string | null;
  created_at: string;
  assigned_to: string | null;
};

type Request = {
  id: string;
  enquiry_id: string;
  requested_by: string;
  request_details: string | null;
  status: string;
  requested_at: string;
};

type Update = {
  id: string;
  quotation_request_id: string;
  received_date: string | null;
  sent_to_customer_date: string | null;
  revision_number: number;
  quotation_reference: string | null;
  quotation_id: string | null;
  notes: string | null;
  created_at: string;
};

type PricedQuote = {
  id: string;
  quote_number: string | null;
  enquiry_id: string;
  status: string;
  quotation_date: string;
  valid_until: string;
  reference: string | null;
  bill_to: Record<string, string> | null;
  tax_mode: string;
  freight: number;
  subtotal: number;
  taxable_value: number;
  cgst: number;
  sgst: number;
  igst: number;
  grand_total: number;
  terms: string | null;
  customer_notes: string | null;
};

type PricedQuoteItem = {
  id: string;
  quotation_id: string;
  position: number;
  name: string;
  description: string | null;
  hsn_sac: string | null;
  quantity: number;
  unit: string | null;
  rate: number;
  discount_pct: number;
  gst_pct: number;
  line_amount: number;
};

type QuotationDetail = {
  request: Request;
  revision: Update | null;
};

type InternalRequestPrintData = {
  request: Request;
  enquiry: Enquiry;
  customerAddress: string | null;
  enquiryProducts: EnquiryProduct[];
  employeeName: string;
};

type EnquiryProduct = {
  id: string;
  enquiry_id: string;
  product_name: string;
  category: string | null;
  description: string | null;
  quantity: string | null;
  unit: string | null;
  requirements: string | null;
  position: number;
};

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};

const printableDate = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleDateString("en-IN") : "—";

const revisionLabel = (revisionNumber: number) =>
  revisionNumber <= 1 ? "Q-001" : `Q-001-R${revisionNumber - 1}`;
const inr = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(value) || 0);
const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character] || character));

export default function Quotations() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, role } = useAuth();
  const isEmployee = role === "employee";
  const canManage = role === "admin" || isEmployee;
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [updates, setUpdates] = useState<Update[]>([]);
  const [pricedQuotes, setPricedQuotes] = useState<PricedQuote[]>([]);
  const [pricedQuoteItems, setPricedQuoteItems] = useState<PricedQuoteItem[]>([]);
  const [enquiryProducts, setEnquiryProducts] = useState<EnquiryProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [selectedRequest, setSelectedRequest] = useState<Request | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<QuotationDetail | null>(null);
  const [selectedPricedQuote, setSelectedPricedQuote] = useState<PricedQuote | null>(null);
  const [salesCategory, setSalesCategory] = useState<"sent" | "received">("sent");
  const [printData, setPrintData] = useState<InternalRequestPrintData | null>(null);
  const [printLoading, setPrintLoading] = useState(false);

  const [receivedDate, setReceivedDate] = useState("");
  const [reference, setReference] = useState("");
  const [revisionNotes, setRevisionNotes] = useState("");
  const [salesLinkRequestId, setSalesLinkRequestId] = useState("");
  const [salesLinkMessage, setSalesLinkMessage] = useState("");
  const [salesLinkMessageRequestId, setSalesLinkMessageRequestId] = useState("");

  async function generateSalesLink(request: Request) {
    setSalesLinkRequestId(request.id);
    setSalesLinkMessageRequestId(request.id);
    setSalesLinkMessage("");
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const { error } = await getSupabase().rpc("create_sales_request_link", { p_request_id: request.id, p_token: token });
    if (error) setSalesLinkMessage(`Could not create link: ${error.message}`);
    else {
      const origin = import.meta.env.VITE_SALES_PORTAL_URL?.trim() || window.location.origin;
      const link = `${origin.replace(/\/$/, "")}/sales-quote/${token}`;
      try {
        await navigator.clipboard.writeText(link);
        setSalesLinkMessage("Private Sales link copied. Share it with Sales.");
      } catch {
        setSalesLinkMessage(`Copy this private Sales link: ${link}`);
      }
    }
    setSalesLinkRequestId("");
  }

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");

    const enquiryQuery = supabase
      .from("enquiries")
      .select("id, customer_id, customer_name, company_name, phone, email, source, product, quantity, location, status, follow_up_date, notes, created_at, assigned_to")
      .order("created_at", { ascending: false });

    if (isEmployee) enquiryQuery.eq("assigned_to", user.id);

    const [e, r, u, p, q, qi] = await Promise.all([
      enquiryQuery,
      getSupabase().from("quotation_requests").select("*").order("requested_at", { ascending: false }),
      getSupabase().from("quotation_updates").select("*").order("created_at", { ascending: false }),
      getSupabase().from("enquiry_products").select("*").order("enquiry_id").order("position"),
      getSupabase().from("quotations").select("*").order("created_at", { ascending: false }),
      getSupabase().from("quotation_items").select("*").order("position"),
    ]);

    if (e.error) setError(e.error.message);
    else setEnquiries((e.data || []) as Enquiry[]);

    if (r.error) setError(r.error.message);
    else setRequests((r.data || []) as Request[]);

    if (u.error) setError(u.error.message);
    else setUpdates((u.data || []) as Update[]);
    if (p.error) setError(p.error.message);
    else setEnquiryProducts((p.data || []) as EnquiryProduct[]);
    if (q.error) setError(`Could not load returned quotation details: ${q.error.message}`);
    else setPricedQuotes((q.data || []) as PricedQuote[]);
    if (qi.error) setError(`Could not load quotation items: ${qi.error.message}`);
    else setPricedQuoteItems((qi.data || []) as PricedQuoteItem[]);

    setLoading(false);
  }, [user, isEmployee]);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    if (!searchParams.has("requested")) return;
    setSuccess("Pricing request sent to Sales. It will appear in the Sales Quotation Requests list.");
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("requested");
      return next;
    }, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!printData) return;

    const frame = window.requestAnimationFrame(() => window.print());
    const clearPrintData = () => setPrintData(null);
    window.addEventListener("afterprint", clearPrintData);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", clearPrintData);
    };
  }, [printData]);

  const enquiryFor = (id: string) => enquiries.find((e) => e.id === id);
  const openRequestDetails = (request: Request) => setSelectedDetail({ request, revision: null });
  const openRevisionDetails = (revision: Update) => {
    const request = requests.find((item) => item.id === revision.quotation_request_id);
    if (!request) {
      setError("The related quotation request could not be found.");
      return;
    }
    setSelectedDetail({ request, revision });
  };
  const openPricedQuote = (revision: Update) => {
    const quote = pricedQuotes.find((item) => item.id === revision.quotation_id);
    if (!quote) {
      setError("The priced quotation is not available. Refresh the page and check that the Sales quotation migration has been applied.");
      return;
    }
    setSelectedPricedQuote(quote);
  };
  const updatesFor = (id: string) =>
    updates.filter((u) => u.quotation_request_id === id)
      .sort((a, b) => a.revision_number - b.revision_number);
  const nextRevisionFor = (id: string) =>
    Math.max(0, ...updatesFor(id).map((update) => update.revision_number)) + 1;

  const printInternalRequest = async () => {
    if (!selectedDetail) return;

    const request = selectedDetail.request;
    const enquiry = enquiryFor(request.enquiry_id);
    if (!enquiry) {
      setError("The related enquiry could not be found.");
      return;
    }

    setPrintLoading(true);
    setError("");

    let customerAddress: string | null = null;
    if (enquiry.customer_id) {
      const { data, error: customerError } = await supabase
        .from("customers")
        .select("address")
        .eq("id", enquiry.customer_id)
        .maybeSingle();
      if (customerError) {
        setError(`Could not load customer address: ${customerError.message}`);
        setPrintLoading(false);
        return;
      }
      customerAddress = data?.address ?? null;
    }

    const { data: productRows, error: productError } = await supabase
      .from("enquiry_products")
      .select("*")
      .eq("enquiry_id", enquiry.id)
      .order("position");
    if (productError) {
      setError(`Could not load enquiry products: ${productError.message}`);
      setPrintLoading(false);
      return;
    }

    const loadedProducts = (productRows || []) as EnquiryProduct[];
    const printProducts = loadedProducts.length
      ? loadedProducts
      : enquiry.product
        ? [{
            id: "legacy",
            enquiry_id: enquiry.id,
            product_name: enquiry.product,
            category: null,
            description: null,
            quantity: enquiry.quantity,
            unit: null,
            requirements: null,
            position: 0,
          }]
        : [];

    const employeeId = enquiry.assigned_to ?? request.requested_by;
    const { data: employee, error: employeeError } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", employeeId)
      .maybeSingle();
    if (employeeError) {
      setError(`Could not load employee name: ${employeeError.message}`);
      setPrintLoading(false);
      return;
    }

    const employeeName =
      employee?.full_name?.trim() ||
      (employeeId === user?.id
        ? user.email || "Current employee"
        : role === "employee"
          ? "Not available in this employee view"
          : "Not provided");

    setPrintData({
      request,
      enquiry,
      customerAddress,
      enquiryProducts: printProducts,
      employeeName,
    });
    setPrintLoading(false);
  };

  const addQuotationUpdate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !selectedRequest) return;

    setSaving(true);
    setError("");
    setSuccess("");

    if (!receivedDate) {
      setError("Enter the date the quotation was received from Sales.");
      setSaving(false);
      return;
    }

    const { data: nextRevision, error: receiveError } = await getSupabase().rpc(
      "record_quotation_received",
      {
        p_request_id: selectedRequest.id,
        p_received_date: receivedDate,
        p_reference: reference.trim() || null,
        p_notes: revisionNotes.trim() || null,
      }
    );

    if (receiveError || typeof nextRevision !== "number") {
      setError(receiveError?.message || "The quotation revision was not recorded.");
      setSaving(false);
      return;
    }

    setSelectedRequest(null);
    setReceivedDate("");
    setReference("");
    setRevisionNotes("");
    await loadData();
    setSuccess(`Sales quotation ${revisionLabel(nextRevision)} recorded as received.`);
    setSalesCategory("received");
    const { data: recordedRevision } = await supabase.from("quotation_updates")
      .select("*").eq("quotation_request_id", selectedRequest.id)
      .eq("revision_number", nextRevision).maybeSingle();
    if (recordedRevision) setSelectedDetail({ request: selectedRequest, revision: recordedRevision as Update });

    setSaving(false);
  };

  const forwardToCustomer = async (revision: Update) => {
    if (!user || !canManage || revision.sent_to_customer_date) return;

    const request = requests.find((r) => r.id === revision.quotation_request_id);
    if (!request) {
      setError("The related Sales quotation request could not be found.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    if (revision.quotation_id) {
      const { error: sendError } = await getSupabase().rpc("mark_returned_quotation_sent", {
        p_revision_id: revision.id,
      });
      if (sendError) {
        setError(sendError.message);
        setSaving(false);
        return;
      }
      await loadData();
      setSelectedPricedQuote(null);
      setSelectedDetail((current) => current?.revision?.id === revision.id
        ? { ...current, revision: { ...current.revision, sent_to_customer_date: today() } }
        : current);
      setSuccess("Priced quotation marked as sent to the customer.");
      setSaving(false);
      return;
    }

    const { data: updatedRevision, error: updateError } = await supabase
      .from("quotation_updates")
      .update({ sent_to_customer_date: today() })
      .eq("id", revision.id)
      .is("sent_to_customer_date", null)
      .select("id")
      .maybeSingle();

    if (updateError || !updatedRevision) {
      setError(updateError?.message || "This quotation has already been forwarded.");
      setSaving(false);
      return;
    }

    setSelectedDetail((current) => {
      if (!current?.revision || current.revision.id !== revision.id) return current;
      return {
        ...current,
        revision: { ...current.revision, sent_to_customer_date: today() },
      };
    });

    const { error: enquiryStatusError } = await supabase
      .from("enquiries")
      .update({
        status: "Quotation Sent to Customer",
        updated_at: new Date().toISOString(),
      })
      .eq("id", request.enquiry_id)
      .neq("status", "Won")
      .neq("status", "Lost");

    await loadData();

    if (enquiryStatusError) {
      setError(`Forwarding date recorded, but enquiry status could not be updated: ${enquiryStatusError.message}`);
    } else {
      setSuccess("Quotation marked as forwarded to the customer.");
    }

    setSaving(false);
  };

  const printPricedQuote = (quote: PricedQuote) => {
    const quoteItems = pricedQuoteItems.filter((item) => item.quotation_id === quote.id)
      .sort((a, b) => a.position - b.position);
    const bill = quote.bill_to || {};
    const rows = quoteItems.map((item) => `<tr><td>${escapeHtml(item.name)}${item.description ? `<small>${escapeHtml(item.description).replace(/\n/g, "<br>")}</small>` : ""}</td><td>${escapeHtml(item.hsn_sac || "—")}</td><td>${escapeHtml(`${item.quantity} ${item.unit || ""}`)}</td><td>${inr(item.rate)}</td><td>${Number(item.discount_pct) || 0}%</td><td>${Number(item.gst_pct) || 0}%</td><td>${inr(item.line_amount)}</td></tr>`).join("");
    const taxLines = quote.tax_mode === "intra"
      ? `<p>CGST <b>${inr(quote.cgst)}</b></p><p>SGST <b>${inr(quote.sgst)}</b></p>`
      : `<p>IGST <b>${inr(quote.igst)}</b></p>`;
    const popup = window.open("", "_blank");
    if (!popup) {
      setError("Allow pop-ups to print or save the quotation as a PDF.");
      return;
    }
    popup.document.open();
    popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(quote.quote_number || "Quotation")}</title><style>@page{size:A4;margin:15mm}*{box-sizing:border-box}body{font:12px/1.5 Arial,sans-serif;color:#24364b;margin:0}header{display:flex;justify-content:space-between;gap:25px;border-bottom:3px solid #123b68;padding-bottom:15px}h1{margin:0;color:#123b68;font-size:22px}h2{margin:0;color:#123b68;font-size:20px}p{margin:4px 0}.parties{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin:20px 0}.party{border:1px solid #d7e0e9;padding:12px;border-radius:5px}.party h3{margin:0 0 7px;color:#123b68}table{width:100%;border-collapse:collapse;margin:15px 0}th,td{border:1px solid #d4dce6;padding:7px 5px;text-align:right;font-size:10px}th{background:#edf2f7}td:first-child,th:first-child{text-align:left}td small{display:block;color:#63758a;margin-top:3px}.totals{width:290px;margin-left:auto}.totals p,.totals h3{display:flex;justify-content:space-between;margin:5px 0}.totals h3{border-top:2px solid #123b68;padding-top:9px;color:#123b68}.terms{margin-top:24px;white-space:pre-line}.sign{margin:50px 0 0 auto;width:210px;border-top:1px solid #61758d;text-align:center;padding-top:8px}</style></head><body><header><div><h1>BALA INDUSTRIES</h1><p>${escapeHtml("Gat No. 88, Jambhul, Maval, Pune")}</p></div><div><h2>QUOTATION</h2><p><b>No.</b> ${escapeHtml(quote.quote_number || "—")}</p><p><b>Date</b> ${escapeHtml(quote.quotation_date)}</p><p><b>Valid until</b> ${escapeHtml(quote.valid_until)}</p></div></header><section class="parties"><div class="party"><h3>From</h3><b>Bala Industries &amp; Entertainment Pvt. Ltd.</b><p>Gat No. 88, Jambhul, Maval, Pune</p></div><div class="party"><h3>Bill to</h3><b>${escapeHtml(bill.name)}</b><p>${escapeHtml(bill.company)}</p><p>${escapeHtml(bill.phone)} · ${escapeHtml(bill.email)}</p><p>${escapeHtml(bill.address)}</p></div></section><table><thead><tr><th>Product</th><th>HSN/SAC</th><th>Quantity</th><th>Rate</th><th>Disc.</th><th>GST</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><section class="totals"><p>Subtotal <b>${inr(quote.subtotal)}</b></p>${taxLines}<p>Freight <b>${inr(quote.freight)}</b></p><h3>Grand total <b>${inr(quote.grand_total)}</b></h3></section>${quote.customer_notes ? `<section class="terms"><h3>Notes</h3><p>${escapeHtml(quote.customer_notes)}</p></section>` : ""}<section class="terms"><h3>Terms and conditions</h3><p>${escapeHtml(quote.terms)}</p></section><div class="sign">Authorised Signatory</div></body></html>`);
    popup.document.close();
    popup.onload = () => { popup.focus(); popup.print(); };
  };

  const statusLabel = (status: string) => {
    if (status === "Response Received") return "Quotation Received";
    if (status === "Sent to Sales") return "Awaiting Sales";
    return status;
  };

  return (
    <>
    <div className="quotations-page">
      <div className="quotations-heading">
        <div>
          <p className="dashboard-eyebrow">MARKETING CRM</p>
          <h1>Quotation Coordination</h1>
          <p className="quotations-subtitle">Coordinate quotation requests with Sales and track customer delivery.</p>
        </div>
        {isEmployee && <Link className="btn-primary" to="/employee/quotations/new">+ Request pricing from Sales</Link>}

      </div>

      {error && <p className="customer-error">{error}</p>}
      {success && <p className="customer-success">{success}</p>}

      {selectedRequest && canManage && createPortal(
        <div className="record-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setSelectedRequest(null); }}>
        <form className="quotation-form quotation-receive-dialog" role="dialog" aria-modal="true" aria-labelledby="quotation-receive-title" onSubmit={addQuotationUpdate} onClick={(event) => event.stopPropagation()}>
          <h2 id="quotation-receive-title">{selectedRequest.status === "Response Received"
            ? "Record Revised Quotation from Sales"
            : "Record Quotation Received from Sales"}</h2>
          <p className="quotation-hint quotation-wide">
            {enquiryFor(selectedRequest.enquiry_id)?.customer_name || "Enquiry"} ·
            {revisionLabel(nextRevisionFor(selectedRequest.id))}
          </p>
          <label>
            Received from Sales
            <input type="date" value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} />
          </label>
          <label className="quotation-wide">
            Quotation reference
            <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Sales quotation reference number" />
          </label>
          <label className="quotation-wide">
            Notes
            <textarea rows={3} value={revisionNotes} onChange={(e) => setRevisionNotes(e.target.value)}
              placeholder="Revision details or customer communication notes" />
          </label>
          <div className="quotation-actions">
            <button type="button" className="btn-secondary" onClick={() => setSelectedRequest(null)}>Cancel</button>
            <button className="btn-primary" type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Quotation Record"}
            </button>
          </div>
        </form>
        </div>, document.body
      )}

      {loading ? <p className="followup-empty">Loading quotation records...</p> : (
        <>
          <div className="quotation-summary">
            <div><strong>{requests.length}</strong><span>Total Requests</span></div>
            <div><strong>{requests.filter((r) => r.status === "Sent to Sales").length}</strong><span>Awaiting Sales</span></div>
            <div><strong>{requests.filter((r) => r.status === "Response Received").length}</strong><span>Quotations Received</span></div>
            <div><strong>{updates.filter((u) => u.sent_to_customer_date).length}</strong><span>Sent to Customers</span></div>
          </div>

          <div className="quotation-category-tabs" role="tablist" aria-label="Sales quotation categories">
            <button type="button" role="tab" aria-selected={salesCategory === "sent"} className={salesCategory === "sent" ? "active" : ""} onClick={() => setSalesCategory("sent")}>Sent to Sales <span>{requests.filter((request) => request.status === "Sent to Sales").length}</span></button>
            <button type="button" role="tab" aria-selected={salesCategory === "received"} className={salesCategory === "received" ? "active" : ""} onClick={() => setSalesCategory("received")}>{role === "admin" ? "Received to Marketing" : "Received from Sales"} <span>{updates.filter((update) => update.received_date).length}</span></button>
          </div>

          {salesCategory === "sent" && <section className="quotation-records">
            <h2>Sent to Sales</h2>
            {requests.filter((r) => r.status === "Sent to Sales").length === 0 ? (
              <p className="followup-empty">No quotation requests recorded.</p>
            ) : requests.filter((r) => r.status === "Sent to Sales").map((request) => {
              const enquiry = enquiryFor(request.enquiry_id);
              return (
                <article
                  className="quotation-card record-clickable"
                  key={request.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`View quotation request for ${enquiry?.customer_name || "customer"}`}
                  onClick={() => openRequestDetails(request)}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return;
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      openRequestDetails(request);
                    }
                  }}
                >
                  <div className="quotation-card-top">
                    <div>
                      <strong>{enquiry?.customer_name || "Enquiry"}</strong>
                      {enquiry?.company_name && <span>{enquiry.company_name}</span>}
                      <p>{request.request_details || "No additional requirements recorded."}</p>
                      <small>Requested: {new Date(request.requested_at).toLocaleDateString("en-IN")}</small>
                    </div>
                    <div className="quotation-card-side">
                      <span className={`quotation-status ${request.status === "Response Received" ? "received" : ""}`}>
                        {statusLabel(request.status)}
                      </span>
                      {canManage && (
                        <button className="btn-primary" onClick={(event) => {
                          event.stopPropagation();
                          setSelectedRequest(request);
                          setReceivedDate("");
                          setReference("");
                          setRevisionNotes("");
                        }}>
                          {request.status === "Response Received"
                            ? "+ Record Revised Quotation"
                            : "+ Record Received Quotation"}
                        </button>
                      )}
                      {isEmployee && request.status === "Sent to Sales" && (
                        <button className="btn-secondary" disabled={salesLinkRequestId === request.id} onClick={(event) => {
                          event.stopPropagation();
                          void generateSalesLink(request);
                        }}>
                          {salesLinkRequestId === request.id ? "Creating link…" : "Generate / copy Sales link"}
                        </button>
                      )}
                    </div>
                  </div>
                  {salesLinkMessage && salesLinkMessageRequestId === request.id && <p role="status">{salesLinkMessage}</p>}
                </article>
              );
            })}
          </section>}

          {salesCategory === "received" && <section className="quotation-records">
            <h2>Quotations Received from Sales</h2>
            {updates.filter((u) => u.received_date).length === 0 ? (
              <p className="followup-empty">No quotations received from Sales yet.</p>
            ) : updates.filter((u) => u.received_date).map((revision) => {
              const request = requests.find((r) => r.id === revision.quotation_request_id);
              const enquiry = request ? enquiryFor(request.enquiry_id) : undefined;
              return (
                <article
                  className="quotation-card record-clickable"
                  key={revision.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`View received quotation revision ${revision.revision_number}`}
                  onClick={() => openRevisionDetails(revision)}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return;
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      openRevisionDetails(revision);
                    }
                  }}
                >
                  <div className="quotation-card-top">
                    <div>
                      <strong>{enquiry?.customer_name || "Enquiry"}</strong>
                      {enquiry?.company_name && <span>{enquiry.company_name}</span>}
                      <p>{revisionLabel(revision.revision_number)} · Ref: {revision.quotation_reference || "—"}</p>
                      <small>Received from Sales: {revision.received_date}</small>
                      {revision.notes && <p>{revision.notes}</p>}
                    </div>
                    <div className="quotation-card-side">
                      {revision.sent_to_customer_date ? (
                        <span className="quotation-status received">Forwarded · {revision.sent_to_customer_date}</span>
                      ) : revision.quotation_id ? (
                        <button
                          className="btn-primary"
                          onClick={(event) => {
                            event.stopPropagation();
                            openPricedQuote(revision);
                          }}
                        >
                          Review & Send to Customer
                        </button>
                      ) : canManage ? (
                        <button
                          className="btn-primary"
                          disabled={saving}
                          onClick={(event) => {
                            event.stopPropagation();
                            void forwardToCustomer(revision);
                          }}
                        >
                          {saving ? "Saving..." : "Send to Customer"}
                        </button>
                      ) : (
                        <span className="quotation-status received">Received</span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </section>}
        </>
      )}
      {selectedDetail && (
        <RecordModal
          title={enquiryFor(selectedDetail.request.enquiry_id)?.customer_name || "Quotation details"}
          status={selectedDetail.revision
            ? selectedDetail.revision.sent_to_customer_date
              ? "Sent to Customer"
              : "Received from Sales"
            : statusLabel(selectedDetail.request.status)}
          onClose={() => setSelectedDetail(null)}
        >
          <DetailSection
            title="Sales quotation request"
            fields={[
              { label: "Request status", value: statusLabel(selectedDetail.request.status) },
              { label: "Requested at", value: new Date(selectedDetail.request.requested_at).toLocaleString("en-IN") },
              { label: "Requested by", value: selectedDetail.request.requested_by === user?.id ? "You" : "Employee" },
              { label: "Request details", value: selectedDetail.request.request_details },
            ]}
          />
          <DetailSection
            title="Linked enquiry and customer"
            fields={[
              { label: "Customer", value: enquiryFor(selectedDetail.request.enquiry_id)?.customer_name },
              { label: "Company", value: enquiryFor(selectedDetail.request.enquiry_id)?.company_name },
              { label: "Phone", value: enquiryFor(selectedDetail.request.enquiry_id)?.phone },
              { label: "Email", value: enquiryFor(selectedDetail.request.enquiry_id)?.email },
              { label: "Product", value: enquiryFor(selectedDetail.request.enquiry_id)?.product },
              { label: "Quantity", value: enquiryFor(selectedDetail.request.enquiry_id)?.quantity },
              { label: "Enquiry status", value: enquiryFor(selectedDetail.request.enquiry_id)?.status },
              { label: "Source", value: enquiryFor(selectedDetail.request.enquiry_id)?.source },
              { label: "Location", value: enquiryFor(selectedDetail.request.enquiry_id)?.location },
            ]}
          />
          <div className="record-detail-actions">
            <button
              type="button"
              className="btn-secondary"
              disabled={printLoading}
              onClick={() => void printInternalRequest()}
            >
              {printLoading ? "Preparing..." : "Print Internal Request"}
            </button>
          </div>
          {selectedDetail.revision ? (
            <DetailSection
              title={`Quotation ${revisionLabel(selectedDetail.revision.revision_number)}`}
              fields={[
                { label: "Quotation reference", value: selectedDetail.revision.quotation_reference },
                { label: "Received from Sales", value: selectedDetail.revision.received_date },
                { label: "Sent to customer", value: selectedDetail.revision.sent_to_customer_date },
                { label: "Revision notes", value: selectedDetail.revision.notes },
              ]}
            />
          ) : (
            <DetailSection title="Quotation revision history">
              {updatesFor(selectedDetail.request.id).length === 0 ? (
                <p className="record-detail-empty">No quotation revisions have been recorded.</p>
              ) : (
                <div className="record-detail-list">
                  {updatesFor(selectedDetail.request.id).map((revision) => (
                    <div className="record-detail-list-item" key={revision.id}>
                      <strong>{revisionLabel(revision.revision_number)} · {revision.sent_to_customer_date ? "Sent to Customer" : "Received from Sales"}</strong>
                      <span>{[
                        revision.quotation_reference && `Ref: ${revision.quotation_reference}`,
                        revision.received_date && `Received: ${revision.received_date}`,
                        revision.sent_to_customer_date && `Sent: ${revision.sent_to_customer_date}`,
                      ].filter(Boolean).join(" · ") || "No revision details recorded."}</span>
                    </div>
                  ))}
                </div>
              )}
            </DetailSection>
          )}
          {selectedDetail.revision && !selectedDetail.revision.sent_to_customer_date && canManage && (
            <div className="record-detail-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={saving}
                onClick={() => {
                  const revision = selectedDetail.revision;
                  if (revision) void forwardToCustomer(revision);
                }}
              >
                {saving ? "Saving..." : "Send to Customer"}
              </button>
            </div>
          )}
          {!selectedDetail.revision?.quotation_id && <p className="record-detail-empty">
            Price details are not stored in this legacy CRM quotation record.
          </p>}
        </RecordModal>
      )}
      {selectedPricedQuote && (
        <RecordModal
          title={selectedPricedQuote.quote_number || "Returned quotation"}
          status={selectedPricedQuote.status === "Sent" ? "Sent to Customer" : "Ready for Marketing"}
          onClose={() => setSelectedPricedQuote(null)}
        >
          <DetailSection
            title="Customer quotation"
            fields={[
              { label: "Customer", value: selectedPricedQuote.bill_to?.name },
              { label: "Company", value: selectedPricedQuote.bill_to?.company },
              { label: "Quote number", value: selectedPricedQuote.quote_number },
              { label: "Date", value: selectedPricedQuote.quotation_date },
              { label: "Valid until", value: selectedPricedQuote.valid_until },
              { label: "Reference", value: selectedPricedQuote.reference },
            ]}
          />
          <DetailSection title="Priced items">
            <div className="record-detail-list">
              {pricedQuoteItems.filter((item) => item.quotation_id === selectedPricedQuote.id)
                .sort((a, b) => a.position - b.position).map((item) => (
                  <div className="record-detail-list-item" key={item.id}>
                    <strong>{item.name} · {inr(item.line_amount)}</strong>
                    <span>{`${item.quantity} ${item.unit || ""}`.trim()} × {inr(item.rate)} · GST {item.gst_pct}%{Number(item.discount_pct) ? ` · Discount ${item.discount_pct}%` : ""}{item.hsn_sac ? ` · HSN ${item.hsn_sac}` : ""}</span>
                    {item.description && <span>{item.description}</span>}
                  </div>
                ))}
            </div>
          </DetailSection>
          <DetailSection
            title="Totals and terms"
            fields={[
              { label: "Subtotal", value: inr(selectedPricedQuote.subtotal) },
              { label: selectedPricedQuote.tax_mode === "intra" ? "CGST" : "IGST", value: inr(selectedPricedQuote.tax_mode === "intra" ? selectedPricedQuote.cgst : selectedPricedQuote.igst) },
              ...(selectedPricedQuote.tax_mode === "intra" ? [{ label: "SGST", value: inr(selectedPricedQuote.sgst) }] : []),
              { label: "Freight", value: inr(selectedPricedQuote.freight) },
              { label: "Grand total", value: inr(selectedPricedQuote.grand_total) },
              { label: "Customer notes", value: selectedPricedQuote.customer_notes },
              { label: "Terms", value: selectedPricedQuote.terms },
            ]}
          />
          <div className="record-detail-actions">
            <button type="button" className="btn-secondary" onClick={() => printPricedQuote(selectedPricedQuote)}>Print / Save as PDF</button>
            {selectedPricedQuote.status === "Draft" && (() => {
              const revision = updates.find((item) => item.quotation_id === selectedPricedQuote.id);
              return revision ? <button type="button" className="btn-primary" disabled={saving} onClick={() => void forwardToCustomer(revision)}>{saving ? "Saving…" : "Send to Customer"}</button> : null;
            })()}
          </div>
        </RecordModal>
      )}
    </div>
    {printData && createPortal(
      <div className="quotation-request-print-host">
        <article className="quotation-request-document">
          <header className="quotation-request-header">
            <div className="quotation-request-brand">
              <span className="quotation-request-monogram" aria-hidden="true">B</span>
              <div>
                <strong>BALA INDUSTRIES</strong>
                <span>INTERNAL QUOTATION REQUEST</span>
              </div>
            </div>
            <div className="quotation-request-meta">
              <p><strong>Request No.</strong> BR-{printData.request.id.toUpperCase()}</p>
              <p><strong>Request Date</strong> {printableDate(printData.request.requested_at)}</p>
              <span>INTERNAL — FOR SALES USE ONLY</span>
            </div>
          </header>

          <section className="quotation-request-section">
            <h2>Customer &amp; Enquiry</h2>
            <div className="quotation-request-grid">
              <p><strong>Customer</strong>{printData.enquiry.customer_name || "—"}</p>
              <p><strong>Company</strong>{printData.enquiry.company_name || "—"}</p>
              <p><strong>Phone</strong>{printData.enquiry.phone || "—"}</p>
              <p><strong>Email</strong>{printData.enquiry.email || "—"}</p>
              <p className="quotation-request-wide">
                <strong>Address</strong>{printData.customerAddress || "—"}
              </p>
              <p><strong>Enquiry Ref.</strong>ENQ-{printData.enquiry.id.slice(0, 8).toUpperCase()}</p>
              <p><strong>Enquiry Date</strong>{printableDate(printData.enquiry.created_at)}</p>
            </div>
          </section>

          <section className="quotation-request-section">
            <h2>Product &amp; Requirements</h2>
            <table className="quotation-request-product-table">
              <thead>
                <tr><th>Product / Category</th><th>Description / Specifications</th><th>Quantity</th><th>Unit</th><th>Requirements</th></tr>
              </thead>
              <tbody>
                {printData.enquiryProducts.map((product) => (
                  <tr key={product.id}>
                    <td>{product.category ? `${product.product_name} / ${product.category}` : product.product_name}</td>
                    <td>{product.description || "—"}</td>
                    <td>{product.quantity || "—"}</td>
                    <td>{product.unit || "—"}</td>
                    <td>{product.requirements || "—"}</td>
                  </tr>
                ))}
                {printData.enquiryProducts.length === 0 && (
                  <tr><td colSpan={5}>No product details recorded.</td></tr>
                )}
              </tbody>
            </table>
            <div className="quotation-request-grid">
              <p><strong>Delivery Location</strong>{printData.enquiry.location || "—"}</p>
              <p><strong>Employee</strong>{printData.employeeName}</p>
              <p className="quotation-request-wide">
                <strong>Customer Requirements</strong>
                {printData.request.request_details || "—"}
              </p>
              <p className="quotation-request-wide">
                <strong>Enquiry Notes</strong>{printData.enquiry.notes || "—"}
              </p>
            </div>
          </section>

          <section className="quotation-request-section">
            <h2>Commercial Details <span>To be completed by Sales</span></h2>
            <div className="quotation-request-commercial-grid">
              {[
                "HSN",
                "Unit Price",
                "Discount",
                "Taxable Value",
                "GST",
                "Freight",
                "Additional Charges",
                "Grand Total",
                "Payment Terms",
                "Delivery Period",
                "Warranty",
              ].map((field) => (
                <div className="quotation-request-commercial-field" key={field}>
                  <strong>{field}</strong>
                  <span aria-hidden="true">&nbsp;</span>
                </div>
              ))}
            </div>
          </section>

          <footer className="quotation-request-footer">
            Internal document for Sales preparation only. Not a customer-facing quotation.
          </footer>
        </article>
      </div>,
      document.body
    )}
    </>
  );
}
