import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

type Enquiry = {
  id: string;
  customer_name: string;
  company_name: string | null;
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

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};

export default function Quotations() {
  const { user, role } = useAuth();
  const isEmployee = role === "employee";
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [updates, setUpdates] = useState<Update[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showRequest, setShowRequest] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<Request | null>(null);

  const [enquiryId, setEnquiryId] = useState("");
  const [requestDetails, setRequestDetails] = useState("");
  const [receivedDate, setReceivedDate] = useState(today());
  const [sentDate, setSentDate] = useState("");
  const [reference, setReference] = useState("");
  const [revisionNotes, setRevisionNotes] = useState("");

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");

    const enquiryQuery = supabase
      .from("enquiries")
      .select("id, customer_name, company_name, assigned_to")
      .order("created_at", { ascending: false });

    if (isEmployee) enquiryQuery.eq("assigned_to", user.id);

    const [e, r, u] = await Promise.all([
      enquiryQuery,
      supabase.from("quotation_requests").select("*").order("requested_at", { ascending: false }),
      supabase.from("quotation_updates").select("*").order("created_at", { ascending: false }),
    ]);

    if (e.error) setError(e.error.message);
    else setEnquiries((e.data || []) as Enquiry[]);

    if (r.error) setError(r.error.message);
    else setRequests((r.data || []) as Request[]);

    if (u.error) setError(u.error.message);
    else setUpdates((u.data || []) as Update[]);

    setLoading(false);
  }, [user, isEmployee]);

  useEffect(() => { loadData(); }, [loadData]);

  const enquiryFor = (id: string) => enquiries.find((e) => e.id === id);
  const updatesFor = (id: string) =>
    updates.filter((u) => u.quotation_request_id === id)
      .sort((a, b) => b.revision_number - a.revision_number);

  const createRequest = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !enquiryId) return;
    setSaving(true);
    setError("");
    setSuccess("");

    const { error: insertError } = await supabase.from("quotation_requests").insert({
      enquiry_id: enquiryId,
      requested_by: user.id,
      request_details: requestDetails.trim() || null,
      status: "Sent to Sales",
    });

    if (insertError) setError(insertError.message);
    else {
      setSuccess("Quotation request recorded as sent to Sales.");
      setShowRequest(false);
      setEnquiryId("");
      setRequestDetails("");
      await loadData();
    }
    setSaving(false);
  };

  const addQuotationUpdate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !selectedRequest) return;
    setSaving(true);
    setError("");
    setSuccess("");

    const previous = updatesFor(selectedRequest.id);
    const nextRevision = previous.length
      ? Math.max(...previous.map((u) => u.revision_number)) + 1
      : 1;

    const { error: insertError } = await supabase.from("quotation_updates").insert({
      quotation_request_id: selectedRequest.id,
      received_date: receivedDate || null,
      sent_to_customer_date: sentDate || null,
      revision_number: nextRevision,
      quotation_reference: reference.trim() || null,
      notes: revisionNotes.trim() || null,
      created_by: user.id,
    });

    if (insertError) {
      setError(insertError.message);
      setSaving(false);
      return;
    }

    const { error: statusError } = await supabase
      .from("quotation_requests")
      .update({ status: "Response Received", updated_at: new Date().toISOString() })
      .eq("id", selectedRequest.id);

    if (statusError) setError(`Quotation saved, but request status could not be updated: ${statusError.message}`);
    else setSuccess(`Revision ${nextRevision} recorded successfully.`);

    setSelectedRequest(null);
    setReceivedDate(today());
    setSentDate("");
    setReference("");
    setRevisionNotes("");
    await loadData();
    setSaving(false);
  };

  const statusLabel = (status: string) => {
    if (status === "Response Received") return "Quotation Received";
    if (status === "Sent to Sales") return "Sent to Sales";
    return status;
  };

  return (
    <div className="quotations-page">
      <div className="quotations-heading">
        <div>
          <p className="dashboard-eyebrow">MARKETING CRM</p>
          <h1>Quotation Coordination</h1>
          <p className="quotations-subtitle">Coordinate quotation requests with Sales and track customer delivery.</p>
        </div>
        {isEmployee && (
          <button className="btn-primary" onClick={() => { setShowRequest(!showRequest); setSelectedRequest(null); }}>
            {showRequest ? "Close" : "+ New Quotation Request"}
          </button>
        )}
      </div>

      {error && <p className="customer-error">{error}</p>}
      {success && <p className="customer-success">{success}</p>}

      {showRequest && isEmployee && (
        <form className="quotation-form" onSubmit={createRequest}>
          <h2>Send Request to Sales</h2>
          <label className="quotation-wide">
            Assigned enquiry *
            <select required value={enquiryId} onChange={(e) => setEnquiryId(e.target.value)}>
              <option value="">Select enquiry</option>
              {enquiries.map((e) => (
                <option value={e.id} key={e.id}>
                  {e.customer_name}{e.company_name ? ` — ${e.company_name}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="quotation-wide">
            Requirements for Sales
            <textarea rows={4} value={requestDetails} onChange={(e) => setRequestDetails(e.target.value)}
              placeholder="Product, quantity, specifications, customer requirements..." />
          </label>
          <p className="quotation-hint quotation-wide">
            This records that the request has been sent to Sales. Sales prepares the quotation separately.
          </p>
          <div className="quotation-actions">
            <button className="btn-primary" type="submit" disabled={saving || !enquiryId}>
              {saving ? "Saving..." : "Record Request"}
            </button>
          </div>
        </form>
      )}

      {selectedRequest && isEmployee && (
        <form className="quotation-form" onSubmit={addQuotationUpdate}>
          <h2>Record Quotation / Revision</h2>
          <p className="quotation-hint quotation-wide">
            {enquiryFor(selectedRequest.enquiry_id)?.customer_name || "Enquiry"} ·
            Revision {updatesFor(selectedRequest.id).length + 1}
          </p>
          <label>
            Received from Sales
            <input type="date" value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} />
          </label>
          <label>
            Sent to customer
            <input type="date" value={sentDate} onChange={(e) => setSentDate(e.target.value)} />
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
            <h2>Quotation Requests</h2>
            {requests.length === 0 ? (
              <p className="followup-empty">No quotation requests recorded.</p>
            ) : requests.map((request) => {
              const enquiry = enquiryFor(request.enquiry_id);
              const revisions = updatesFor(request.id);
              return (
                <article className="quotation-card" key={request.id}>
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
                      {isEmployee && request.status !== "Cancelled" && (
                        <button className="btn-primary" onClick={() => {
                          setSelectedRequest(request);
                          setShowRequest(false);
                          setReceivedDate(today());
                          setSentDate("");
                          setReference("");
                          setRevisionNotes("");
                        }}>
                          + Add Revision
                        </button>
                      )}
                    </div>
                  </div>
                  {revisions.length > 0 && (
                    <div className="quotation-revisions">
                      <strong>Quotation History</strong>
                      {revisions.map((revision) => (
                        <div className="quotation-revision" key={revision.id}>
                          <b>Revision {revision.revision_number}</b>
                          <span>Ref: {revision.quotation_reference || "—"}</span>
                          <span>Received: {revision.received_date || "—"}</span>
                          <span>Sent to customer: {revision.sent_to_customer_date || "Not recorded"}</span>
                          {revision.notes && <p>{revision.notes}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}
