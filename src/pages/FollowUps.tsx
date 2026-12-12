import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

type Enquiry = {
  id: string;
  customer_name: string;
  company_name: string | null;
  status: string;
  assigned_to: string | null;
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
  const isEmployee = role === "employee";
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [selected, setSelected] = useState<FollowUp | null>(null);
  const [enquiryId, setEnquiryId] = useState("");
  const [scheduledDate, setScheduledDate] = useState(localDate());
  const [purpose, setPurpose] = useState("");
  const [response, setResponse] = useState("");
  const [completionNotes, setCompletionNotes] = useState("");
  const [nextDate, setNextDate] = useState("");

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");

    const enquiryQuery = supabase
      .from("enquiries")
      .select("id, customer_name, company_name, status, assigned_to")
      .order("created_at", { ascending: false });

    if (isEmployee) enquiryQuery.eq("assigned_to", user.id);

    const [enquiryResult, followUpResult] = await Promise.all([
      enquiryQuery,
      supabase.from("follow_ups").select("*").order("scheduled_date", { ascending: true }),
    ]);

    if (enquiryResult.error) setError(enquiryResult.error.message);
    else setEnquiries((enquiryResult.data || []) as Enquiry[]);

    if (followUpResult.error) setError(followUpResult.error.message);
    else setFollowUps((followUpResult.data || []) as FollowUp[]);

    setLoading(false);
  }, [user, isEmployee]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const enquiryFor = (id: string) => enquiries.find((item) => item.id === id);

  const createFollowUp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !enquiryId || !scheduledDate) return;

    setSaving(true);
    setError("");
    setSuccess("");

    const { error: insertError } = await supabase.from("follow_ups").insert({
      enquiry_id: enquiryId,
      employee_id: user.id,
      scheduled_date: scheduledDate,
      notes: purpose.trim() || null,
    });

    if (insertError) {
      setError(insertError.message);
    } else {
      setSuccess("Follow-up scheduled.");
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

    setSaving(true);
    setError("");
    setSuccess("");

    const { error: updateError } = await supabase
      .from("follow_ups")
      .update({
        customer_response: response.trim() || null,
        notes: [selected.notes, completionNotes.trim()].filter(Boolean).join("\n\n") || null,
        completed_at: new Date().toISOString(),
        next_follow_up_date: nextDate || null,
        is_completed: true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", selected.id);

    if (updateError) {
      setError(updateError.message);
      setSaving(false);
      return;
    }

    if (nextDate) {
      const { error: nextError } = await supabase.from("follow_ups").insert({
        enquiry_id: selected.enquiry_id,
        employee_id: user.id,
        scheduled_date: nextDate,
        notes: "Next follow-up",
      });

      if (nextError) {
        setError(`Current follow-up completed, but next follow-up could not be scheduled: ${nextError.message}`);
        setSelected(null);
        await loadData();
        setSaving(false);
        return;
      }
    }

    setSuccess(nextDate ? "Follow-up completed and next follow-up scheduled." : "Follow-up completed.");
    setSelected(null);
    setResponse("");
    setCompletionNotes("");
    setNextDate("");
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
              <article className="followup-card" key={item.id}>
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
                  {isEmployee && !item.is_completed && (
                    <button className="btn-primary followup-complete-btn" onClick={() => {
                      setSelected(item);
                      setResponse("");
                      setCompletionNotes("");
                      setNextDate("");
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
        {isEmployee && (
          <button className="btn-primary" onClick={() => { setShowForm(!showForm); setSelected(null); }}>
            {showForm ? "Close" : "+ Schedule Follow-up"}
          </button>
        )}
      </div>

      {error && <p className="customer-error">{error}</p>}
      {success && <p className="customer-success">{success}</p>}

      {showForm && isEmployee && (
        <form className="followup-form" onSubmit={createFollowUp}>
          <h2>Schedule a Follow-up</h2>
          <label>
            Assigned enquiry *
            <select required value={enquiryId} onChange={(e) => setEnquiryId(e.target.value)}>
              <option value="">Select an enquiry</option>
              {enquiries.map((item) => (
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

      {selected && isEmployee && (
        <form className="followup-form" onSubmit={completeFollowUp}>
          <h2>Complete Follow-up</h2>
          <p className="followup-form-context">
            {enquiryFor(selected.enquiry_id)?.customer_name || "Enquiry"} · Scheduled {selected.scheduled_date}
          </p>
          <label className="followup-wide">
            Customer response
            <textarea rows={3} value={response} onChange={(e) => setResponse(e.target.value)} placeholder="What did the customer say?" />
          </label>
          <label className="followup-wide">
            Notes
            <textarea rows={2} value={completionNotes} onChange={(e) => setCompletionNotes(e.target.value)} placeholder="Add call or meeting notes" />
          </label>
          <label>
            Next follow-up date
            <input type="date" min={today} value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
          </label>
          <p className="followup-hint">Leave the date empty if no further follow-up is required.</p>
          <div className="followup-form-actions">
            <button type="button" className="btn-secondary" onClick={() => setSelected(null)}>Cancel</button>
            <button className="btn-primary" type="submit" disabled={saving}>{saving ? "Saving..." : "Mark Completed"}</button>
          </div>
        </form>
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
          {renderSection("Overdue", overdue, "No overdue follow-ups.")}
          {renderSection("Due Today", dueToday, "No follow-ups due today.")}
          {renderSection("Upcoming", upcoming, "No upcoming follow-ups.")}
          {renderSection("Completed History", completed, "No completed follow-ups yet.")}
        </>
      )}
    </div>
  );
}
