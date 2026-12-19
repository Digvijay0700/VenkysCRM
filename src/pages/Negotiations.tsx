import { useCallback, useEffect, useState } from "react";
import { getSupabase, supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

type Enquiry = {
  id: string;
  customer_name: string;
  company_name: string | null;
  assigned_to: string | null;
  status: string;
};

type Negotiation = {
  id: string;
  enquiry_id: string;
  employee_id: string;
  discussion_date: string;
  customer_response: string | null;
  notes: string | null;
  next_action: string | null;
  created_at: string;
  customer_decision: string | null;
  follow_up_type: string | null;
  revision_reason: string | null;
  requested_changes: string | null;
  relevant_products: string | null;
  quantity_changes: string | null;
  price_discount_changes: string | null;
  next_follow_up_date: string | null;
  quotation_request_id: string | null;
};

type QuotationRequest = {
  id: string;
  enquiry_id: string;
};

export default function Negotiations() {
  const { user, role } = useAuth();
  const isEmployee = role === "employee";

  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [records, setRecords] = useState<Negotiation[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [selectedEnquiry, setSelectedEnquiry] = useState("");
  const [discussionDate, setDiscussionDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [customerResponse, setCustomerResponse] = useState("");
  const [notes, setNotes] = useState("");
  const [nextAction, setNextAction] = useState("");
  const [customerDecision, setCustomerDecision] = useState("");
  const [followUpType, setFollowUpType] = useState("");
  const [revisionReason, setRevisionReason] = useState("");
  const [requestedChanges, setRequestedChanges] = useState("");
  const [relevantProducts, setRelevantProducts] = useState("");
  const [quantityChanges, setQuantityChanges] = useState("");
  const [priceChanges, setPriceChanges] = useState("");
  const [nextFollowUpDate, setNextFollowUpDate] = useState("");
  const [quotationRequests, setQuotationRequests] = useState<QuotationRequest[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");

    const enquiryQuery = supabase
      .from("enquiries")
      .select("id, customer_name, company_name, assigned_to, status")
      .order("created_at", { ascending: false });

    if (isEmployee) enquiryQuery.eq("assigned_to", user.id);

    const [e, n, q] = await Promise.all([
      enquiryQuery,
      supabase
        .from("negotiations")
        .select("*")
        .order("discussion_date", { ascending: false }),
      supabase
        .from("quotation_requests")
        .select("id, enquiry_id")
        .order("requested_at", { ascending: false }),
    ]);

    if (e.error) setError(e.error.message);
    else setEnquiries((e.data || []) as Enquiry[]);

    if (n.error) setError(n.error.message);
    else setRecords((n.data || []) as Negotiation[]);
    if (q.error) setError(q.error.message);
    else setQuotationRequests((q.data || []) as QuotationRequest[]);

    setLoading(false);
  }, [user, isEmployee]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const enquiryFor = (id: string) => enquiries.find((e) => e.id === id);

  const addNegotiation = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !selectedEnquiry) return;
    if (!customerDecision) {
      setError("Select the customer's response.");
      return;
    }
    if (customerDecision === "Follow-up Again" && !followUpType) {
      setError("Choose Ordinary Follow-up or Revised Quotation Required.");
      return;
    }
    if (customerDecision === "Follow-up Again" && !nextFollowUpDate) {
      setError("Select the next follow-up date.");
      return;
    }
    if (customerDecision === "Follow-up Again" && followUpType === "Revised Quotation Required" &&
        (!revisionReason.trim() || !requestedChanges.trim())) {
      setError("Enter the revision reason and requested changes.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    const linkedRequest = quotationRequests
      .find((request) => request.enquiry_id === selectedEnquiry);

    const nextActionText = customerDecision === "Confirmed"
      ? "Customer confirmed quotation; awaiting advance payment"
      : customerDecision === "Not Confirmed"
        ? "Customer did not confirm quotation"
        : followUpType === "Revised Quotation Required"
          ? "Prepare revised quotation and send to customer"
          : "Ordinary follow-up";

    const { error: insertError } = await getSupabase().from("negotiations").insert({
      enquiry_id: selectedEnquiry,
      employee_id: user.id,
      discussion_date: discussionDate
        ? new Date(`${discussionDate}T12:00:00`).toISOString()
        : new Date().toISOString(),
      customer_response: customerResponse.trim() || null,
      notes: notes.trim() || null,
      next_action: nextAction.trim() || nextActionText,
      customer_decision: customerDecision,
      follow_up_type: customerDecision === "Follow-up Again" ? followUpType : null,
      revision_reason: followUpType === "Revised Quotation Required" ? revisionReason.trim() : null,
      requested_changes: followUpType === "Revised Quotation Required" ? requestedChanges.trim() : null,
      relevant_products: followUpType === "Revised Quotation Required" ? relevantProducts.trim() || null : null,
      quantity_changes: followUpType === "Revised Quotation Required" ? quantityChanges.trim() || null : null,
      price_discount_changes: followUpType === "Revised Quotation Required" ? priceChanges.trim() || null : null,
      next_follow_up_date: customerDecision === "Follow-up Again" ? nextFollowUpDate : null,
      quotation_request_id: linkedRequest?.id || null,
    });

    if (insertError) {
      setError(insertError.message);
    } else {
      if (customerDecision === "Follow-up Again") {
        await getSupabase().from("follow_ups").insert({
          enquiry_id: selectedEnquiry,
          employee_id: user.id,
          scheduled_date: nextFollowUpDate,
          notes: followUpType === "Revised Quotation Required"
            ? `Revised quotation required: ${revisionReason.trim()}`
            : `Ordinary follow-up: ${notes.trim() || "Discussion notes recorded"}`,
        });
      }

      const nextStatus = customerDecision === "Confirmed"
        ? "Awaiting Advance Payment"
        : customerDecision === "Not Confirmed"
          ? "Lost"
          : "Follow-up";
      const { error: statusError } = await getSupabase().from("enquiries")
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq("id", selectedEnquiry).neq("status", "Won").neq("status", "Lost");
      if (statusError) setError(`Negotiation saved, but enquiry status was not updated: ${statusError.message}`);
      else setSuccess("Negotiation discussion recorded.");
      setShowForm(false);
      setSelectedEnquiry("");
      setDiscussionDate(new Date().toISOString().slice(0, 10));
      setCustomerResponse("");
      setNotes("");
      setNextAction("");
      setCustomerDecision("");
      setFollowUpType("");
      setRevisionReason("");
      setRequestedChanges("");
      setRelevantProducts("");
      setQuantityChanges("");
      setPriceChanges("");
      setNextFollowUpDate("");
      await loadData();
    }

    setSaving(false);
  };

  const markCustomerAccepted = async (enquiry: Enquiry) => {
    if (!isEmployee || !user || enquiry.status !== "Negotiation") return;

    setAcceptingId(enquiry.id);
    setError("");
    setSuccess("");

    const { data, error: updateError } = await supabase
      .from("enquiries")
      .update({
        status: "Awaiting Advance Payment",
        updated_at: new Date().toISOString(),
      })
      .eq("id", enquiry.id)
      .eq("status", "Negotiation")
      .select("id")
      .maybeSingle();

    if (updateError) {
      setError(updateError.message);
    } else if (!data) {
      setError("This enquiry has changed. Refresh and check its current status.");
    } else {
      setSuccess(`${enquiry.customer_name}: customer acceptance recorded. Awaiting advance payment.`);
      await loadData();
    }

    setAcceptingId(null);
  };

  const groupedRecords = enquiries.map((enquiry) => ({
    enquiry,
    history: records.filter((r) => r.enquiry_id === enquiry.id),
  })).filter((group) => group.history.length > 0);

  return (
    <div className="negotiations-page">
      <div className="negotiations-heading">
        <div>
          <p className="dashboard-eyebrow">MARKETING CRM</p>
          <h1>Negotiations</h1>
          <p className="negotiations-subtitle">
            Record customer discussions, counteroffers and next actions.
          </p>
        </div>
        {isEmployee && (
          <button
            className="btn-primary"
            onClick={() => setShowForm((current) => !current)}
          >
            {showForm ? "Close" : "+ Record Negotiation"}
          </button>
        )}
      </div>

      {error && <p className="customer-error">{error}</p>}
      {success && <p className="customer-success">{success}</p>}

      {showForm && isEmployee && (
        <form className="negotiation-form" onSubmit={addNegotiation}>
          <h2>New Negotiation Entry</h2>

          <label className="negotiation-wide">
            Assigned enquiry *
            <select
              required
              value={selectedEnquiry}
              onChange={(e) => setSelectedEnquiry(e.target.value)}
            >
              <option value="">Select enquiry</option>
              {enquiries.map((enquiry) => (
                <option key={enquiry.id} value={enquiry.id}>
                  {enquiry.customer_name}
                  {enquiry.company_name ? ` — ${enquiry.company_name}` : ""}
                </option>
              ))}
            </select>
          </label>

          <label>
            Discussion date *
            <input
              type="date"
              required
              value={discussionDate}
              onChange={(e) => setDiscussionDate(e.target.value)}
            />
          </label>

          <label className="negotiation-wide">
            Customer response *
            <select required value={customerDecision}
              onChange={(event) => setCustomerDecision(event.target.value)}>
              <option value="">Select response</option>
              <option value="Confirmed">Confirmed</option>
              <option value="Not Confirmed">Not Confirmed</option>
              <option value="Follow-up Again">Follow-up Again</option>
            </select>
          </label>

          {customerDecision === "Follow-up Again" && (
            <>
              <label className="negotiation-wide">
                Follow-up type *
                <select required value={followUpType}
                  onChange={(event) => setFollowUpType(event.target.value)}>
                  <option value="">Select follow-up type</option>
                  <option value="Ordinary Follow-up">Ordinary Follow-up</option>
                  <option value="Revised Quotation Required">Revised Quotation Required</option>
                </select>
              </label>
              {followUpType === "Revised Quotation Required" && (
                <>
                  <label className="negotiation-wide">Reason for revision *
                    <textarea required rows={2} value={revisionReason}
                      onChange={(event) => setRevisionReason(event.target.value)}
                      placeholder="Why does the quotation need revision?" />
                  </label>
                  <label className="negotiation-wide">Requested changes *
                    <textarea required rows={3} value={requestedChanges}
                      onChange={(event) => setRequestedChanges(event.target.value)}
                      placeholder="Specifications, quantities, commercial terms or product changes" />
                  </label>
                  <label>Relevant products
                    <input value={relevantProducts}
                      onChange={(event) => setRelevantProducts(event.target.value)} />
                  </label>
                  <label>Quantity changes
                    <input value={quantityChanges}
                      onChange={(event) => setQuantityChanges(event.target.value)} />
                  </label>
                  <label>Price or discount changes
                    <input value={priceChanges}
                      onChange={(event) => setPriceChanges(event.target.value)} />
                  </label>
                </>
              )}
              <label>Next follow-up date *
                <input type="date" required min={new Date().toISOString().slice(0, 10)}
                  value={nextFollowUpDate}
                  onChange={(event) => setNextFollowUpDate(event.target.value)} />
              </label>
            </>
          )}

          <label className="negotiation-wide">
            Customer response / counteroffer
            <textarea
              rows={3}
              value={customerResponse}
              onChange={(e) => setCustomerResponse(e.target.value)}
              placeholder="Customer feedback, objections, expected price or requested changes..."
            />
          </label>

          <label className="negotiation-wide">
            Discussion notes
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Discussion summary, pricing coordination with Sales, decisions..."
            />
          </label>

          <label className="negotiation-wide">
            Next action
            <textarea
              rows={2}
              value={nextAction}
              onChange={(e) => setNextAction(e.target.value)}
              placeholder="Example: Request revised price from Sales; call customer on 15 Dec."
            />
          </label>

          <div className="negotiation-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowForm(false)}
            >
              Cancel
            </button>
            <button
              className="btn-primary"
              type="submit"
              disabled={saving || !selectedEnquiry}
            >
              {saving ? "Saving..." : "Save Negotiation"}
            </button>
          </div>
        </form>
      )}

      <div className="negotiation-summary">
        <div>
          <strong>{records.length}</strong>
          <span>Total Discussions</span>
        </div>
        <div>
          <strong>{groupedRecords.length}</strong>
          <span>Enquiries in Negotiation History</span>
        </div>
        <div>
          <strong>{records.filter((r) => r.next_action).length}</strong>
          <span>Next Actions Recorded</span>
        </div>
      </div>

      <section className="negotiation-records">
        <h2>Negotiation History</h2>

        {loading ? (
          <p className="followup-empty">Loading negotiation records...</p>
        ) : groupedRecords.length === 0 ? (
          <p className="followup-empty">No negotiation discussions recorded yet.</p>
        ) : (
          groupedRecords.map(({ enquiry, history }) => (
            <article className="negotiation-card" key={enquiry.id}>
              <div className="negotiation-card-heading">
                <div>
                  <strong>{enquiry.customer_name}</strong>
                  {enquiry.company_name && <span>{enquiry.company_name}</span>}
                </div>
                <div className="negotiation-card-actions">
                  <span className="negotiation-count">
                    {history.length} {history.length === 1 ? "Discussion" : "Discussions"}
                  </span>
                  {isEmployee && enquiry.status === "Negotiation" && (
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={acceptingId === enquiry.id}
                      onClick={() => markCustomerAccepted(enquiry)}
                    >
                      {acceptingId === enquiry.id ? "Updating..." : "Customer Accepted"}
                    </button>
                  )}
                  {enquiry.status === "Awaiting Advance Payment" && (
                    <span className="negotiation-count">Awaiting Advance</span>
                  )}
                </div>
              </div>

              <div className="negotiation-history">
                {history.map((record) => (
                  <div className="negotiation-entry" key={record.id}>
                    <div className="negotiation-entry-date">
                      {new Date(record.discussion_date).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </div>

                    {record.customer_response && (
                      <div>
                        <span className="negotiation-field-label">Customer response / counteroffer</span>
                        <p>{record.customer_response}</p>
                      </div>
                    )}
                    {record.customer_decision && (
                      <div>
                        <span className="negotiation-field-label">Customer decision</span>
                        <p>{record.customer_decision}{record.follow_up_type ? ` · ${record.follow_up_type}` : ""}</p>
                      </div>
                    )}
                    {record.revision_reason && (
                      <div>
                        <span className="negotiation-field-label">Quotation revision request</span>
                        <p>Reason: {record.revision_reason}</p>
                        {record.requested_changes && <p>Changes: {record.requested_changes}</p>}
                        {record.relevant_products && <p>Products: {record.relevant_products}</p>}
                        {record.quantity_changes && <p>Quantities: {record.quantity_changes}</p>}
                        {record.price_discount_changes && <p>Price / discount: {record.price_discount_changes}</p>}
                      </div>
                    )}

                    {record.notes && (
                      <div>
                        <span className="negotiation-field-label">Discussion notes</span>
                        <p>{record.notes}</p>
                      </div>
                    )}

                    {record.next_action && (
                      <div className="negotiation-next-action">
                        <span className="negotiation-field-label">Next action</span>
                        <p>{record.next_action}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
