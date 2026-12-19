import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { getSupabase, supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import RecordModal, { DetailSection } from "../components/RecordModal";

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
  assigned_to: string | null;
  follow_up_date: string | null;
  notes: string | null;
  created_at: string;
};

type FollowUp = {
  id: string;
  enquiry_id: string;
  employee_id: string;
  scheduled_date: string;
  customer_response: string | null;
  notes: string | null;
  completed_at: string | null;
  next_follow_up_date: string | null;
  is_completed: boolean;
  created_at: string;
};

const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default function FollowUps() {
  const { user, role } = useAuth();
  const [searchParams] = useSearchParams();
  const isEmployee = role === "employee";
  const canManage = role === "admin" || isEmployee;
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [selected, setSelected] = useState<FollowUp | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<FollowUp | null>(null);
  const [enquiryId, setEnquiryId] = useState("");
  const [scheduledDate, setScheduledDate] = useState(localDate());
  const [purpose, setPurpose] = useState("");
  const [response, setResponse] = useState("");
  const [completionNotes, setCompletionNotes] = useState("");
  const [nextDate, setNextDate] = useState("");
  const [outcome, setOutcome] = useState("yes");

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");

    const enquiryQuery = supabase
      .from("enquiries")
      .select("id, customer_id, customer_name, company_name, phone, email, source, product, quantity, location, status, assigned_to, follow_up_date, notes, created_at")
      .order("created_at", { ascending: false });

    if (isEmployee) enquiryQuery.eq("assigned_to", user.id);

    const [enquiryResult, followUpResult, holdResult] = await Promise.all([
      enquiryQuery,
      getSupabase().from("follow_ups").select("*").order("scheduled_date", { ascending: true }),
      getSupabase().from("hold_requests").select("enquiry_id, hold_until").eq("status", "Approved").gt("hold_until", new Date().toISOString()),
    ]);

    if (enquiryResult.error) setError(enquiryResult.error.message);
    else setEnquiries((enquiryResult.data || []) as Enquiry[]);

    if (followUpResult.error) setError(followUpResult.error.message);
    else {
      const heldIds = new Set((holdResult.data || []).map(x => x.enquiry_id));
      setEnquiries((enquiryResult.data || []).filter(x => !heldIds.has(x.id)) as Enquiry[]);
      setFollowUps((followUpResult.data || []).filter(x => !heldIds.has(x.enquiry_id)) as FollowUp[]);
    }
    if (holdResult.error) setError(holdResult.error.message);

    setLoading(false);
  }, [user, isEmployee]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const reminderId = searchParams.get("reminder");
    if (!reminderId || loading) return;
    const reminder = followUps.find((item) => item.id === reminderId);
    if (reminder) setSelectedDetail(reminder);
  }, [searchParams, loading, followUps]);

  const enquiryFor = (id: string) => enquiries.find((item) => item.id === id);

  const createFollowUp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !enquiryId || !scheduledDate) return;
    const targetEnquiry = enquiryFor(enquiryId);
    if (!targetEnquiry || targetEnquiry.status === "Lost" || targetEnquiry.status === "Won") {
      setError("Follow-ups cannot be scheduled for a Lost or Won enquiry.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    const { error: insertError } = await getSupabase().from("follow_ups").insert({
      enquiry_id: enquiryId,
      employee_id: enquiries.find((item) => item.id === enquiryId)?.assigned_to || user.id,
      scheduled_date: scheduledDate,
      notes: purpose.trim() || null,
    });

    if (insertError) {
      setError(insertError.message);
    } else {
      const { data: updatedEnquiry, error: statusError } = await getSupabase().from("enquiries")
        .update({ status: "Follow-up", updated_at: new Date().toISOString() })
        .eq("id", enquiryId)
        .neq("status", "Won")
        .neq("status", "Lost")
        .select("id")
        .maybeSingle();
      if (statusError || !updatedEnquiry) {
        setError(statusError?.message || "The enquiry is no longer active; follow-up was not scheduled.");
      } else {
        setSuccess("Follow-up scheduled.");
      }
      setShowForm(false);
      setEnquiryId("");
      setPurpose("");
      setScheduledDate(localDate());
      await loadData();
    }
    setSaving(false);
  };

  const completeFollowUp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected || !user) return;
    const selectedEnquiry = enquiryFor(selected.enquiry_id);
    if (!selectedEnquiry || selectedEnquiry.status === "Lost" || selectedEnquiry.status === "Won") {
      setError("This enquiry is no longer active, so its follow-up cannot change the outcome.");
      return;
    }

    if (outcome === "no-followup" && !nextDate) {
      setError("Select the next follow-up date.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    const customerDecision =
      outcome === "yes" ? "Accepted quotation" :
      outcome === "no-lost" ? "Rejected quotation — Lost" :
      "Rejected quotation — Follow-up again";

    const { data: updatedFollowUp, error: updateError } = await supabase
      .from("follow_ups")
      .update({
        customer_response: [customerDecision, response.trim()].filter(Boolean).join(": "),
        notes: [selected.notes, completionNotes.trim()].filter(Boolean).join("\\n\\n") || null,
        completed_at: new Date().toISOString(),
        next_follow_up_date: outcome === "no-followup" ? nextDate : null,
        is_completed: true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", selected.id)
      .eq("is_completed", false)
      .select("id")
      .maybeSingle();

    if (updateError) {
      setError(updateError.message);
      setSaving(false);
      return;
    }

    if (!updatedFollowUp) {
      setError("This follow-up is no longer available to you. Refresh and check its current assignment.");
      await loadData();
      setSaving(false);
      return;
    }

    if (outcome === "no-followup") {
      const { error: nextError } = await getSupabase().from("follow_ups").insert({
        enquiry_id: selected.enquiry_id,
        employee_id: selected.employee_id,
        scheduled_date: nextDate,
        notes: "Follow-up after customer requested more time.",
      });

      if (nextError) {
        setError("Current follow-up completed, but the next follow-up could not be scheduled: " + nextError.message);
        await loadData();
        setSaving(false);
        return;
      }
    }

    const nextStatus =
      outcome === "yes" ? "Awaiting Advance Payment" :
      outcome === "no-lost" ? "Lost" : "Follow-up";

    const { data: updatedEnquiry, error: statusError } = await supabase
      .from("enquiries")
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq("id", selected.enquiry_id)
      .neq("status", "Won")
      .neq("status", "Lost")
      .select("id")
      .maybeSingle();

    if (statusError || !updatedEnquiry) {
      setError("Follow-up was completed, but the enquiry status could not be updated: " +
        (statusError?.message || "The enquiry is now Lost or Won."));
    } else {
      setSuccess(
        outcome === "yes" ? "Customer accepted. Enquiry moved to Awaiting Advance Payment." :
        outcome === "no-lost" ? "Enquiry marked Lost." :
        "Follow-up completed and another follow-up scheduled."
      );
    }

    setSelected(null);
    setResponse("");
    setCompletionNotes("");
    setNextDate("");
    setOutcome("yes");
    await loadData();
    setSaving(false);
  };

  const today = localDate();
  const pending = followUps.filter((item) => !item.is_completed);
  const overdue = pending.filter((item) => item.scheduled_date < today);
  const dueToday = pending.filter((item) => item.scheduled_date === today);
  const upcoming = pending.filter((item) => item.scheduled_date > today);
  const completed = followUps.filter((item) => item.is_completed);

  const renderSection = (heading: string, items: FollowUp[], empty: string) => (
    <section className="followup-section">
      <div className="followup-section-heading">
        <h2>{heading}</h2>
        <span>{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="followup-empty">{empty}</p>
      ) : (
        <div className="followup-list">
          {items.map((item) => {
            const enquiry = enquiryFor(item.enquiry_id);
            return (
              <article
                className={`followup-card record-clickable${item.is_completed ? " is-completed" : item.scheduled_date < today ? " is-overdue" : ""}`}
                key={item.id}
                tabIndex={0}
                role="button"
                aria-label={`View ${item.is_completed ? "completed" : item.scheduled_date < today ? "overdue" : "scheduled"} follow-up details for ${enquiry?.customer_name || "enquiry"}`}
                onClick={() => setSelectedDetail(item)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedDetail(item);
                  }
                }}
              >
                <div className="followup-card-main">
                  <strong>{enquiry?.customer_name || "Enquiry"}</strong>
                  {enquiry?.company_name && <span>{enquiry.company_name}</span>}
                  <span className="followup-purpose">{item.notes || "No notes added"}</span>
                  {item.customer_response && (
                    <span className="followup-response">Response: {item.customer_response}</span>
                  )}
                </div>
                <div className="followup-card-side">
                  <span className="followup-date">{item.scheduled_date}</span>
                  {enquiry && <span className="followup-status">{enquiry.status}</span>}
                  {canManage && !item.is_completed && enquiry?.status !== "Lost" && enquiry?.status !== "Won" && (
                    <button className="btn-primary followup-complete-btn" onClick={(event) => {
                      event.stopPropagation();
                      setSelectedDetail(null);
                      setSelected(item);
                      setResponse("");
                      setCompletionNotes("");
                      setNextDate("");
                      setOutcome("yes");
                    }}>
                      Complete
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <div className="followups-page">
      <div className="followups-heading">
        <div>
          <p className="dashboard-eyebrow">MARKETING CRM</p>
          <h1>Follow-ups</h1>
          <p className="followups-subtitle">Track customer conversations and scheduled actions.</p>
        </div>
        {canManage && (
          <button className="btn-primary" onClick={() => { setShowForm(!showForm); setSelected(null); }}>
            {showForm ? "Close" : "+ Schedule Follow-up"}
          </button>
        )}
      </div>

      {error && <p className="customer-error">{error}</p>}
      {success && <p className="customer-success">{success}</p>}

      {showForm && canManage && (
        <form className="followup-form" onSubmit={createFollowUp}>
          <h2>Schedule a Follow-up</h2>
          <label>
            Assigned enquiry *
            <select required value={enquiryId} onChange={(e) => setEnquiryId(e.target.value)}>
              <option value="">Select an enquiry</option>
              {enquiries.filter((item) => item.status !== "Lost" && item.status !== "Won").map((item) => (
                <option value={item.id} key={item.id}>
                  {item.customer_name}{item.company_name ? ` — ${item.company_name}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            Follow-up date *
            <input type="date" required min={today} value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} />
          </label>
          <label className="followup-wide">
            Purpose / notes
            <textarea rows={3} value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="What needs to be discussed?" />
          </label>
          <div className="followup-form-actions">
            <button className="btn-primary" type="submit" disabled={saving || !enquiryId}>
              {saving ? "Saving..." : "Schedule"}
            </button>
          </div>
        </form>
      )}

      {selected && canManage && createPortal(
        <div className="record-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setSelected(null); }}>
        <form className="followup-form followup-completion-dialog" role="dialog" aria-modal="true" aria-labelledby="followup-completion-title" onSubmit={completeFollowUp}>
          <h2 id="followup-completion-title">Customer Follow-up Outcome</h2>
          <p className="followup-form-context">
            {enquiryFor(selected.enquiry_id)?.customer_name || "Enquiry"} · Scheduled {selected.scheduled_date}
          </p>

          <label className="followup-wide">
            Customer decision *
            <select value={outcome} onChange={(e) => setOutcome(e.target.value)} required>
              <option value="yes">Yes — Customer accepts quotation</option>
              <option value="no-followup">No — Follow up again</option>
              <option value="no-lost">No — Mark enquiry Lost</option>
            </select>
          </label>

          {outcome === "no-followup" && (
            <label>
              Next follow-up date *
              <input type="date" required min={today} value={nextDate}
                onChange={(e) => setNextDate(e.target.value)} />
            </label>
          )}

          {outcome === "no-lost" && (
            <label className="followup-wide">
              Reason for Lost *
              <textarea required rows={2} value={response}
                onChange={(e) => setResponse(e.target.value)}
                placeholder="Why did the customer reject the quotation?" />
            </label>
          )}

          {outcome !== "no-lost" && (
            <label className="followup-wide">
              Customer response / details
              <textarea rows={3} value={response}
                onChange={(e) => setResponse(e.target.value)}
                placeholder="Record what the customer said" />
            </label>
          )}

          <label className="followup-wide">
            Notes
            <textarea rows={2} value={completionNotes}
              onChange={(e) => setCompletionNotes(e.target.value)}
              placeholder="Add call or meeting notes" />
          </label>

          <div className="followup-form-actions">
            <button type="button" className="btn-secondary"
              onClick={() => setSelected(null)}>Cancel</button>
            <button className="btn-primary" type="submit" disabled={saving}>
              {saving ? "Saving..." :
                outcome === "yes" ? "Confirm Acceptance" :
                outcome === "no-lost" ? "Mark Lost" : "Schedule Next Follow-up"}
            </button>
          </div>
        </form>
        </div>, document.body
      )}

      {loading ? (
        <p className="followup-empty">Loading follow-ups...</p>
      ) : (
        <>
          <div className="followup-summary">
            <div><strong>{overdue.length}</strong><span>Overdue</span></div>
            <div><strong>{dueToday.length}</strong><span>Due Today</span></div>
            <div><strong>{upcoming.length}</strong><span>Upcoming</span></div>
            <div><strong>{completed.length}</strong><span>Completed</span></div>
          </div>
          {[
            { key: "overdue", title: "Overdue", items: overdue, empty: "No overdue follow-ups." },
            { key: "today", title: "Due Today", items: dueToday, empty: "No follow-ups due today." },
            { key: "upcoming", title: "Upcoming", items: upcoming, empty: "No upcoming follow-ups." },
            { key: "completed", title: "Completed History", items: completed, empty: "No completed follow-ups yet." },
          ]
            .filter((section) => !searchParams.get("filter") || section.key === searchParams.get("filter"))
            .map((section) => renderSection(section.title, section.items, section.empty))}
        </>
      )}
      {selectedDetail && (
        <RecordModal
          title={enquiryFor(selectedDetail.enquiry_id)?.customer_name || "Follow-up details"}
          status={selectedDetail.is_completed ? "Completed" : selectedDetail.scheduled_date < today ? "Overdue" : "Scheduled"}
          onClose={() => setSelectedDetail(null)}
        >
          <DetailSection
            title="Customer and enquiry"
            fields={[
              { label: "Customer", value: enquiryFor(selectedDetail.enquiry_id)?.customer_name },
              { label: "Company", value: enquiryFor(selectedDetail.enquiry_id)?.company_name },
              { label: "Phone", value: enquiryFor(selectedDetail.enquiry_id)?.phone },
              { label: "Email", value: enquiryFor(selectedDetail.enquiry_id)?.email },
              { label: "Product", value: enquiryFor(selectedDetail.enquiry_id)?.product },
              { label: "Quantity", value: enquiryFor(selectedDetail.enquiry_id)?.quantity },
              { label: "Enquiry status", value: enquiryFor(selectedDetail.enquiry_id)?.status },
              { label: "Enquiry location", value: enquiryFor(selectedDetail.enquiry_id)?.location },
            ]}
          />
          <DetailSection
            title="Follow-up record"
            fields={[
              { label: "Scheduled date", value: selectedDetail.scheduled_date },
              { label: "Status", value: selectedDetail.is_completed ? "Completed" : selectedDetail.scheduled_date < today ? "Overdue" : "Scheduled" },
              { label: "Completed at", value: selectedDetail.completed_at ? new Date(selectedDetail.completed_at).toLocaleString("en-IN") : null },
              { label: "Customer response", value: selectedDetail.customer_response },
              { label: "Notes", value: selectedDetail.notes },
              { label: "Next follow-up date", value: selectedDetail.next_follow_up_date },
            ]}
          />
          <DetailSection title="Related follow-up history">
            {followUps.filter((item) => item.enquiry_id === selectedDetail.enquiry_id).length === 0 ? (
              <p className="record-detail-empty">No related follow-up history.</p>
            ) : (
              <div className="record-detail-list">
                {followUps
                  .filter((item) => item.enquiry_id === selectedDetail.enquiry_id)
                  .sort((a, b) => b.scheduled_date.localeCompare(a.scheduled_date))
                  .map((item) => (
                    <div className="record-detail-list-item" key={item.id}>
                      <strong>{item.scheduled_date} · {item.is_completed ? "Completed" : item.scheduled_date < today ? "Overdue" : "Scheduled"}</strong>
                      <span>{[item.customer_response, item.notes].filter(Boolean).join(" · ") || "No notes recorded."}</span>
                    </div>
                  ))}
              </div>
            )}
          </DetailSection>
          {canManage && !selectedDetail.is_completed && (
            <div className="record-detail-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setSelectedDetail(null);
                  setSelected(selectedDetail);
                  setResponse("");
                  setCompletionNotes("");
                  setNextDate("");
                  setOutcome("yes");
                }}
              >
                Complete Follow-up
              </button>
            </div>
          )}
        </RecordModal>
      )}
    </div>
  );
}
