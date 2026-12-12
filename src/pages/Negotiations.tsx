import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

type Enquiry = {
  id: string;
  customer_name: string;
  company_name: string | null;
  assigned_to: string | null;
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
};

export default function Negotiations() {
  const { user, role } = useAuth();
  const isEmployee = role === "employee";

  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [records, setRecords] = useState<Negotiation[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [selectedEnquiry, setSelectedEnquiry] = useState("");
  const [discussionDate, setDiscussionDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [customerResponse, setCustomerResponse] = useState("");
  const [notes, setNotes] = useState("");
  const [nextAction, setNextAction] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");

    const enquiryQuery = supabase
      .from("enquiries")
      .select("id, customer_name, company_name, assigned_to")
      .order("created_at", { ascending: false });

    if (isEmployee) enquiryQuery.eq("assigned_to", user.id);

    const [e, n] = await Promise.all([
      enquiryQuery,
      supabase
        .from("negotiations")
        .select("*")
        .order("discussion_date", { ascending: false }),
    ]);

    if (e.error) setError(e.error.message);
    else setEnquiries((e.data || []) as Enquiry[]);

    if (n.error) setError(n.error.message);
    else setRecords((n.data || []) as Negotiation[]);

    setLoading(false);
  }, [user, isEmployee]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const enquiryFor = (id: string) => enquiries.find((e) => e.id === id);

  const addNegotiation = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !selectedEnquiry) return;

    setSaving(true);
    setError("");
    setSuccess("");

    const { error: insertError } = await supabase.from("negotiations").insert({
      enquiry_id: selectedEnquiry,
      employee_id: user.id,
      discussion_date: discussionDate
        ? new Date(`${discussionDate}T12:00:00`).toISOString()
        : new Date().toISOString(),
      customer_response: customerResponse.trim() || null,
      notes: notes.trim() || null,
      next_action: nextAction.trim() || null,
    });

    if (insertError) {
      setError(insertError.message);
    } else {
      setSuccess("Negotiation discussion recorded.");
      setShowForm(false);
      setSelectedEnquiry("");
      setDiscussionDate(new Date().toISOString().slice(0, 10));
      setCustomerResponse("");
      setNotes("");
      setNextAction("");
      await loadData();
    }

    setSaving(false);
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
                <span className="negotiation-count">
                  {history.length} {history.length === 1 ? "Discussion" : "Discussions"}
                </span>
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
