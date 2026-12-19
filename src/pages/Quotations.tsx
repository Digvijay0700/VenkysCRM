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
  notes: string | null;
  created_at: string;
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

export default function Quotations() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, role } = useAuth();
  const isEmployee = role === "employee";
  const canManage = role === "admin" || isEmployee;
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [updates, setUpdates] = useState<Update[]>([]);
  const [enquiryProducts, setEnquiryProducts] = useState<EnquiryProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [selectedRequest, setSelectedRequest] = useState<Request | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<QuotationDetail | null>(null);
  const [printData, setPrintData] = useState<InternalRequestPrintData | null>(null);
  const [printLoading, setPrintLoading] = useState(false);

  const [receivedDate, setReceivedDate] = useState("");
  const [reference, setReference] = useState("");
  const [revisionNotes, setRevisionNotes] = useState("");

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");

    const enquiryQuery = supabase
      .from("enquiries")
      .select("id, customer_id, customer_name, company_name, phone, email, source, product, quantity, location, status, follow_up_date, notes, created_at, assigned_to")
      .order("created_at", { ascending: false });

    if (isEmployee) enquiryQuery.eq("assigned_to", user.id);

    const [e, r, u, p] = await Promise.all([
      enquiryQuery,
      getSupabase().from("quotation_requests").select("*").order("requested_at", { ascending: false }),
      getSupabase().from("quotation_updates").select("*").order("created_at", { ascending: false }),
      getSupabase().from("enquiry_products").select("*").order("enquiry_id").order("position"),
    ]);

    if (e.error) setError(e.error.message);
    else setEnquiries((e.data || []) as Enquiry[]);

    if (r.error) setError(r.error.message);
    else setRequests((r.data || []) as Request[]);

    if (u.error) setError(u.error.message);
    else setUpdates((u.data || []) as Update[]);
    if (p.error) setError(p.error.message);
    else setEnquiryProducts((p.data || []) as EnquiryProduct[]);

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

      {selectedRequest && canManage && (
        <form className="quotation-form" onSubmit={addQuotationUpdate}>
          <h2>{selectedRequest.status === "Response Received"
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
      )}

      {loading ? <p className="followup-empty">Loading quotation records...</p> : (
        <>
          <div className="quotation-summary">
            <div><strong>{requests.length}</strong><span>Total Requests</span></div>
            <div><strong>{requests.filter((r) => r.status === "Sent to Sales").length}</strong><span>Awaiting Sales</span></div>
            <div><strong>{requests.filter((r) => r.status === "Response Received").length}</strong><span>Quotations Received</span></div>
            <div><strong>{updates.filter((u) => u.sent_to_customer_date).length}</strong><span>Sent to Customers</span></div>
          </div>

          <section className="quotation-records">
            <h2>Sales Quotation Requests</h2>
            {requests.filter((r) => r.status === "Sent to Sales" || r.status === "Response Received").length === 0 ? (
              <p className="followup-empty">No quotation requests recorded.</p>
            ) : requests.filter((r) => r.status === "Sent to Sales" || r.status === "Response Received").map((request) => {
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
                    </div>
                  </div>
                </article>
              );
            })}
          </section>

          <section className="quotation-records">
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
                      ) : canManage ? (
                        <button
                          className="btn-primary"
                          disabled={saving}
                          onClick={(event) => {
                            event.stopPropagation();
                            void forwardToCustomer(revision);
                          }}
                        >
                          {saving ? "Saving..." : "Forward to Customer"}
                        </button>
                      ) : (
                        <span className="quotation-status received">Received</span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </section>

          <section className="quotation-records">
            <h2>Quotations Sent to Customers</h2>
            {updates.filter((u) => u.sent_to_customer_date).length === 0 ? (
              <p className="followup-empty">No quotations sent to customers yet.</p>
            ) : updates.filter((u) => u.sent_to_customer_date).map((revision) => {
              const request = requests.find((r) => r.id === revision.quotation_request_id);
              const enquiry = request ? enquiryFor(request.enquiry_id) : undefined;
              return (
                <article
                  className="quotation-card record-clickable"
                  key={revision.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`View sent quotation revision ${revision.revision_number}`}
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
                      <small>Sent to Customer: {revision.sent_to_customer_date}</small>
                      {revision.notes && <p>{revision.notes}</p>}
                    </div>
                    <span className="quotation-status received">Sent</span>
                  </div>
                </article>
              );
            })}
          </section>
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
                {saving ? "Saving..." : "Forward to Customer"}
              </button>
            </div>
          )}
          <p className="record-detail-empty">
            Price details are not stored in the CRM quotation records.
          </p>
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
