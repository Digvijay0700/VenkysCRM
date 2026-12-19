import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

type Hold = {
  id: string;
  enquiry_id: string;
  requested_by: string;
  reason: string;
  status: string;
  requested_at: string;
  decided_by: string | null;
  decided_at: string | null;
  hold_until: string | null;
  admin_note: string | null;
};

type Handover = {
  id: string;
  enquiry_id: string;
  handed_over_by: string;
  handed_over_at: string;
  notes: string | null;
};

type Enquiry = {
  id: string;
  customer_name: string;
  company_name: string | null;
  status: string;
};

type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
};

export default function HoldHandover() {
  const [holds, setHolds] = useState<Hold[]>([]);
  const [handovers, setHandovers] = useState<Handover[]>([]);
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    const [h, s, e, p] = await Promise.all([
      supabase.from("hold_requests").select("*").order("requested_at", { ascending: false }),
      supabase.from("sales_handovers").select("*").order("handed_over_at", { ascending: false }),
      supabase.from("enquiries").select("id, customer_name, company_name, status"),
      supabase.from("profiles").select("id, full_name, email"),
    ]);
    const failure = h.error || s.error || e.error || p.error;
    if (failure) setError(failure.message);
    else {
      setHolds((h.data || []) as Hold[]);
      setHandovers((s.data || []) as Handover[]);
      setEnquiries((e.data || []) as Enquiry[]);
      setProfiles((p.data || []) as Profile[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const enquiry = (id: string) => enquiries.find(x => x.id === id);
  const person = (id: string | null) => {
    if (!id) return "—";
    const p = profiles.find(x => x.id === id);
    return p?.full_name || p?.email || "Unknown";
  };
  const date = (value: string | null) =>
    value ? new Date(value).toLocaleString("en-IN") : "—";

  async function decide(id: string, approve: boolean) {
    setSaving(id);
    setError("");
    setSuccess("");
    const { error } = await supabase.rpc("decide_hold_request", {
      p_request_id: id,
      p_approve: approve,
      p_admin_note: notes[id]?.trim() || null,
    });
    if (error) setError(error.message);
    else {
      setSuccess(approve ? "Hold approved for 48 hours." : "Hold request rejected.");
      await loadData();
    }
    setSaving("");
  }

  const pending = holds.filter(x => x.status === "Pending");
  const active = holds.filter(x => x.status === "Approved" && x.hold_until && new Date(x.hold_until) > new Date());
  const expired = holds.filter(x => x.status === "Approved" && x.hold_until && new Date(x.hold_until) <= new Date());
  const rejected = holds.filter(x => x.status === "Rejected");

  function holdCard(item: Hold, actionable = false) {
    const customer = enquiry(item.enquiry_id);
    return (
      <article className="hold-card" key={item.id}>
        <div className="hold-card-top">
          <div>
            <strong>{customer?.customer_name || "Enquiry"}</strong>
            <p>{customer?.company_name || "—"} · {customer?.status || "—"}</p>
          </div>
          <span className={`hold-badge ${item.status.toLowerCase()}`}>{item.status}</span>
        </div>
        <p><strong>Reason:</strong> {item.reason}</p>
        <p><strong>Requested by:</strong> {person(item.requested_by)}</p>
        <p><strong>Requested:</strong> {date(item.requested_at)}</p>
        {item.decided_by && <p><strong>Decision by:</strong> {person(item.decided_by)} · {date(item.decided_at)}</p>}
        {item.hold_until && <p><strong>Hold expires:</strong> {date(item.hold_until)}</p>}
        {item.admin_note && <p><strong>Admin note:</strong> {item.admin_note}</p>}
        {actionable && <>
          <textarea rows={2} placeholder="Optional Admin note" value={notes[item.id] || ""}
            onChange={e => setNotes(old => ({ ...old, [item.id]: e.target.value }))} />
          <div className="hold-actions">
            <button disabled={saving === item.id} onClick={() => decide(item.id, true)}>
              {saving === item.id ? "Saving..." : "Approve 48 Hours"}
            </button>
            <button className="btn-secondary" disabled={saving === item.id} onClick={() => decide(item.id, false)}>
              Reject
            </button>
          </div>
        </>}
      </article>
    );
  }

  return (
    <div className="hold-page">
      <div className="enquiries-heading">
        <div>
          <p className="dashboard-eyebrow">ADMIN CONTROL</p>
          <h1>Hold & Handover</h1>
          <p className="mute">Review Hold requests and monitor completed Sales handovers.</p>
        </div>
        <button onClick={loadData}>Refresh</button>
      </div>
      {error && <p className="customer-error">{error}</p>}
      {success && <p className="customer-success">{success}</p>}
      {loading ? <p className="mute">Loading records...</p> : <>
        <div className="hold-summary">
          <div><strong>{pending.length}</strong><span>Pending Requests</span></div>
          <div><strong>{active.length}</strong><span>Active Holds</span></div>
          <div><strong>{expired.length}</strong><span>Expired Holds</span></div>
          <div><strong>{handovers.length}</strong><span>Sales Handovers</span></div>
        </div>
        <section className="hold-section">
          <h2>Pending Hold Requests ({pending.length})</h2>
          {pending.length ? pending.map(x => holdCard(x, true)) : <p className="mute">No pending requests.</p>}
        </section>
        <section className="hold-section">
          <h2>Approved Holds ({active.length})</h2>
          {active.length ? active.map(x => holdCard(x)) : <p className="mute">No active Holds.</p>}
        </section>
        <section className="hold-section">
          <h2>Expired Holds ({expired.length})</h2>
          {expired.length ? expired.map(x => holdCard(x)) : <p className="mute">No expired Holds.</p>}
        </section>
        <section className="hold-section">
          <h2>Rejected Requests ({rejected.length})</h2>
          {rejected.length ? rejected.map(x => holdCard(x)) : <p className="mute">No rejected requests.</p>}
        </section>
        <section className="hold-section">
          <h2>Sales Handovers ({handovers.length})</h2>
          {handovers.length ? handovers.map(item => {
            const customer = enquiry(item.enquiry_id);
            return <article className="hold-card" key={item.id}>
              <strong>{customer?.customer_name || "Enquiry"}</strong>
              <p>{customer?.company_name || "—"} · {customer?.status || "—"}</p>
              <p><strong>Handed over by:</strong> {person(item.handed_over_by)}</p>
              <p><strong>Date:</strong> {date(item.handed_over_at)}</p>
              <p><strong>Notes:</strong> {item.notes || "—"}</p>
            </article>;
          }) : <p className="mute">No Sales handovers recorded.</p>}
        </section>
      </>}
    </div>
  );
}
