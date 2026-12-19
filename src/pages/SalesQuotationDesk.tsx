import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { getSupabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import { company } from "../config/company";
import { calculateQuotation } from "./quotationMath";
import "./SalesQuotationDesk.css";

type SalesRequest = {
  id: string;
  enquiry_id: string;
  request_details: string | null;
  status: string;
  requested_at: string;
};
type SalesEnquiry = {
  id: string;
  customer_id: string | null;
  customer_name: string;
  company_name: string | null;
  phone: string;
  email: string | null;
  location: string | null;
  address: string | null;
  status: string;
  created_at: string;
};
type RequestedProduct = {
  id: string;
  product_name: string;
  category: string | null;
  description: string | null;
  quantity: string | null;
  unit: string | null;
  requirements: string | null;
  position: number;
};
type QueueEntry = { request: SalesRequest; enquiry: SalesEnquiry; products: RequestedProduct[] };
type PriceLine = { rate: string; discount_pct: string; gst_pct: string; hsn_sac: string };

const dateToday = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const currency = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value);
const emptyPrice = (): PriceLine => ({ rate: "", discount_pct: "0", gst_pct: "18", hsn_sac: "" });
const requestedQuantity = (value: string | null) => Number(value?.match(/^\d+(?:\.\d+)?/)?.[0] || 0);

export default function SalesQuotationDesk() {
  const { user } = useAuth();
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [prices, setPrices] = useState<Record<number, PriceLine>>({});
  const [taxMode, setTaxMode] = useState<"intra" | "inter">("intra");
  const [freight, setFreight] = useState("0");
  const [validUntil, setValidUntil] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() + 15);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  });
  const [reference, setReference] = useState("");
  const [terms, setTerms] = useState<string>(company.defaultTerms);
  const [customerNotes, setCustomerNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: loadError } = await getSupabase().rpc("get_sales_quote_queue");
    if (loadError) {
      setError(loadError.message);
      setQueue([]);
    } else {
      const rawEntries = (Array.isArray(data) ? data : []) as QueueEntry[];
      const entries = rawEntries.map((entry) => ({
        ...entry,
        products: entry.products.map((product, index) => ({ ...product, position: index + 1 })),
      }));
      setQueue(entries);
      setSelectedId((current) => entries.some((entry) => entry.request.id === current && entry.request.status === "Sent to Sales")
        ? current
        : entries.find((entry) => entry.request.status === "Sent to Sales")?.request.id || "");
    }
    setLoading(false);
  }, []);

  useEffect(() => { void loadQueue(); }, [loadQueue]);

  const pending = queue.filter((entry) => entry.request.status === "Sent to Sales");
  const returned = queue.filter((entry) => entry.request.status === "Response Received");
  const selected = pending.find((entry) => entry.request.id === selectedId) || null;
  useEffect(() => {
    if (selected) setTaxMode(selected.enquiry.location?.toLowerCase().includes("maharashtra") ? "intra" : "inter");
  }, [selected?.request.id]);
  const filledPrices = selected?.products.map((product) => prices[product.position] || emptyPrice()) || [];
  const totals = useMemo(() => calculateQuotation(
    (selected?.products || []).map((product, index) => ({
      quantity: requestedQuantity(product.quantity),
      rate: Number(filledPrices[index]?.rate) || 0,
      discountPct: Number(filledPrices[index]?.discount_pct) || 0,
      gstPct: Number(filledPrices[index]?.gst_pct) || 0,
    })), 0, Number(freight) || 0,
  ), [selected, prices, freight]);

  function chooseRequest(entry: QueueEntry) {
    setSelectedId(entry.request.id);
    setPrices(Object.fromEntries(entry.products.map((product) => [product.position, emptyPrice()])));
    setReference("");
    setCustomerNotes("");
    setError("");
    setMessage("");
    setTaxMode(entry.enquiry.location?.toLowerCase().includes("maharashtra") ? "intra" : "inter");
  }

  function updatePrice(position: number, field: keyof PriceLine, value: string) {
    setPrices((current) => ({
      ...current,
      [position]: { ...(current[position] || emptyPrice()), [field]: value },
    }));
  }

  async function returnQuotation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setError("");
    setMessage("");
    if (selected.products.some((product) => requestedQuantity(product.quantity) <= 0)) {
      setError("A requested quantity is missing or invalid. Ask Marketing to correct the request before pricing it.");
      return;
    }
    if (selected.products.some((product) => !prices[product.position]?.rate.trim())) {
      setError("Enter a unit price for every requested product.");
      return;
    }

    setSaving(true);
    const { data, error: returnError } = await getSupabase().rpc("return_sales_quotation", {
      p_request_id: selected.request.id,
      p_quote: {
        quotation_date: dateToday(),
        valid_until: validUntil,
        reference: reference.trim() || null,
        prepared_by: user?.user_metadata?.full_name || user?.email || "Sales",
        tax_mode: taxMode,
        freight: Number(freight) || 0,
        terms: terms.trim() || null,
        customer_notes: customerNotes.trim() || null,
      },
      p_item_prices: selected.products.map((product) => ({
        position: product.position,
        rate: Number(prices[product.position].rate),
        discount_pct: Number(prices[product.position].discount_pct) || 0,
        gst_pct: Number(prices[product.position].gst_pct) || 0,
        hsn_sac: prices[product.position].hsn_sac.trim() || null,
      })),
    });

    if (returnError) {
      setError(returnError.message);
      setSaving(false);
      return;
    }
    setMessage(`Quotation ${data?.quote_number || ""} returned to Marketing.`);
    setSelectedId("");
    await loadQueue();
    setSaving(false);
  }

  return (
    <main className="sales-desk">
      <header className="sales-desk-header">
        <div>
          <p className="dashboard-eyebrow">BALA INDUSTRIES · SALES</p>
          <h1>Quotation Pricing Desk</h1>
          <p>Price the requested products and return a completed quotation to Marketing.</p>
        </div>
        <button type="button" className="sales-desk-refresh" onClick={() => void loadQueue()} disabled={loading}>Refresh queue</button>
      </header>

      {error && <p className="sales-desk-alert error" role="alert">{error}</p>}
      {message && <p className="sales-desk-alert success" role="status">{message}</p>}

      <div className="sales-desk-stats">
        <div><span>Waiting for Sales</span><strong>{pending.length}</strong></div>
        <div><span>Returned to Marketing</span><strong>{returned.length}</strong></div>
      </div>

      <div className="sales-desk-layout">
        <aside className="sales-queue-panel">
          <div className="sales-queue-heading"><h2>Incoming requests</h2><span>{pending.length}</span></div>
          {loading ? <p className="sales-queue-empty">Loading requests…</p> : pending.length === 0 ? (
            <p className="sales-queue-empty">No quotation requests are waiting for pricing.</p>
          ) : pending.map((entry) => (
            <button type="button" className={`sales-queue-item${entry.request.id === selectedId ? " selected" : ""}`} key={entry.request.id} onClick={() => chooseRequest(entry)}>
              <span className="sales-queue-item-top"><strong>{entry.enquiry.customer_name}</strong><time>{new Date(entry.request.requested_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</time></span>
              <span>{entry.enquiry.company_name || "Individual customer"}</span>
              <small>{entry.products.length} item{entry.products.length === 1 ? "" : "s"} · {entry.products.map((item) => item.product_name).slice(0, 2).join(", ")}</small>
            </button>
          ))}
        </aside>

        <section className="sales-workspace">
          {!selected ? (
            <div className="sales-workspace-empty"><span>₹</span><h2>Select a request to begin</h2><p>Incoming Marketing requests will appear in the list.</p></div>
          ) : (
            <form onSubmit={returnQuotation}>
              <div className="sales-workspace-heading">
                <div><span className="sales-request-tag">PRICING REQUEST</span><h2>{selected.enquiry.customer_name}</h2><p>{[selected.enquiry.company_name, selected.enquiry.phone, selected.enquiry.email].filter(Boolean).join(" · ")}</p></div>
                <span className="sales-status-pill">Waiting for pricing</span>
              </div>
              <div className="sales-request-context">
                <div><small>Requested</small><strong>{new Date(selected.request.requested_at).toLocaleDateString("en-IN")}</strong></div>
                <div><small>Delivery location</small><strong>{selected.enquiry.location || "Not specified"}</strong></div>
                <div><small>Customer requirements</small><strong>{selected.request.request_details || "None provided"}</strong></div>
              </div>

              <section className="sales-pricing-section">
                <div className="sales-section-title"><div><h3>Requested products</h3><p>Fill in price, tax, and discount details for each item.</p></div><strong>{selected.products.length} items</strong></div>
                <div className="sales-pricing-table-wrap">
                  <table className="sales-pricing-table">
                    <thead><tr><th>Product</th><th>Qty</th><th>Unit</th><th>HSN / SAC</th><th>Unit price (₹)</th><th>Discount %</th><th>GST %</th><th>Line total</th></tr></thead>
                    <tbody>{selected.products.map((product) => {
                      const price = prices[product.position] || emptyPrice();
                      const quantity = requestedQuantity(product.quantity);
                      const lineAmount = quantity * (Number(price.rate) || 0) * (1 - (Number(price.discount_pct) || 0) / 100);
                      return <tr key={product.id}>
                        <td><strong>{product.product_name}</strong>{(product.category || product.requirements || product.description) && <small>{[product.category, product.requirements, product.description].filter(Boolean).join(" · ")}</small>}</td>
                        <td>{product.quantity || "—"}</td><td>{product.unit || "—"}</td>
                        <td><input aria-label={`HSN or SAC for ${product.product_name}`} value={price.hsn_sac} onChange={(event) => updatePrice(product.position, "hsn_sac", event.target.value)} placeholder="Code" /></td>
                        <td><input aria-label={`Unit price for ${product.product_name}`} type="number" min="0" step="0.01" required value={price.rate} onChange={(event) => updatePrice(product.position, "rate", event.target.value)} placeholder="0.00" /></td>
                        <td><input aria-label={`Discount percent for ${product.product_name}`} type="number" min="0" max="100" step="0.01" value={price.discount_pct} onChange={(event) => updatePrice(product.position, "discount_pct", event.target.value)} /></td>
                        <td><input aria-label={`GST percent for ${product.product_name}`} type="number" min="0" max="100" step="0.01" value={price.gst_pct} onChange={(event) => updatePrice(product.position, "gst_pct", event.target.value)} /></td>
                        <td className="sales-line-total">{currency(lineAmount)}</td>
                      </tr>;
                    })}</tbody>
                  </table>
                </div>
              </section>

              <section className="sales-quote-settings">
                <h3>Quotation details</h3>
                <div className="sales-settings-grid">
                  <label>Tax location<select value={taxMode} onChange={(event) => setTaxMode(event.target.value as "intra" | "inter")}><option value="intra">Intra-state · CGST + SGST</option><option value="inter">Inter-state · IGST</option></select></label>
                  <label>Valid until<input type="date" min={dateToday()} required value={validUntil} onChange={(event) => setValidUntil(event.target.value)} /></label>
                  <label>Quotation reference<input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Optional reference" /></label>
                  <label>Freight (₹)<input type="number" min="0" step="0.01" value={freight} onChange={(event) => setFreight(event.target.value)} /></label>
                  <label className="sales-settings-wide">Terms and conditions<textarea rows={3} value={terms} onChange={(event) => setTerms(event.target.value)} /></label>
                  <label className="sales-settings-wide">Notes for the customer<textarea rows={2} value={customerNotes} onChange={(event) => setCustomerNotes(event.target.value)} placeholder="Optional message included with the quote" /></label>
                </div>
              </section>

              <aside className="sales-total-box">
                <p>Subtotal <strong>{currency(totals.subtotal)}</strong></p>
                {taxMode === "intra" ? <><p>CGST <strong>{currency(totals.tax / 2)}</strong></p><p>SGST <strong>{currency(totals.tax / 2)}</strong></p></> : <p>IGST <strong>{currency(totals.tax)}</strong></p>}
                <p>Freight <strong>{currency(Number(freight) || 0)}</strong></p><h3>Grand total <strong>{currency(totals.grandTotal)}</strong></h3>
              </aside>

              <footer className="sales-submit-bar"><span>Returning this quote updates Marketing’s quotation page.</span><button type="submit" disabled={saving}>{saving ? "Returning quotation…" : "Return priced quotation to Marketing"}</button></footer>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
