import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { getSupabase } from "../lib/supabase";
import { company } from "../config/company";
import { calculateQuotation } from "./quotationMath";
import "./SalesQuotationDesk.css";

type Product = { id: string; product_name: string; quantity: string | null; unit: string | null; description?: string | null; requirements?: string | null; position: number };
type RequestData = { request: { id: string; request_details: string | null; requested_at: string }; enquiry: { customer_name: string; company_name: string | null; phone: string; email: string | null; location: string | null }; products: Product[] };
type Price = { rate: string; discount: string; gst: string; hsn: string };
const today = () => new Date().toISOString().slice(0, 10);

export default function PublicSalesQuote() {
  const { token = "" } = useParams();
  const [data, setData] = useState<RequestData | null>(null);
  const [prices, setPrices] = useState<Record<number, Price>>({});
  const [tax, setTax] = useState<"intra" | "inter">("intra");
  const [validUntil, setValidUntil] = useState(() => { const date = new Date(); date.setDate(date.getDate() + 15); return date.toISOString().slice(0, 10); });
  const [freight, setFreight] = useState("0");
  const [reference, setReference] = useState("");
  const [terms, setTerms] = useState<string>(company.defaultTerms);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    void getSupabase().rpc("get_sales_request_by_token", { p_token: token }).then(({ data: result, error: requestError }) => {
      if (requestError) setError(requestError.message);
      else {
        const requestData = result as RequestData;
        setData(requestData);
        setPrices(Object.fromEntries(requestData.products.map((product) => [product.position, { rate: "", discount: "0", gst: "18", hsn: "" }])));
        setTax(requestData.enquiry.location?.toLowerCase().includes("maharashtra") ? "intra" : "inter");
      }
      setLoading(false);
    });
  }, [token]);

  const totals = useMemo(() => calculateQuotation((data?.products || []).map((product) => {
    const price = prices[product.position];
    const quantity = Number(product.quantity?.match(/^\d+(?:\.\d+)?/)?.[0] || 0);
    return { quantity, rate: Number(price?.rate) || 0, discountPct: Number(price?.discount) || 0, gstPct: Number(price?.gst) || 0 };
  }), 0, Number(freight) || 0), [data, prices, freight]);

  function edit(position: number, field: keyof Price, value: string) {
    setPrices((current) => ({ ...current, [position]: { ...current[position], [field]: value } }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    setSaving(true); setError("");
    const { error: saveError } = await getSupabase().rpc("return_sales_quote_by_token", {
      p_token: token,
      p_quote: { quotation_date: today(), valid_until: validUntil, reference: reference.trim() || null, prepared_by: "Sales", tax_mode: tax, freight: Number(freight) || 0, terms: terms.trim() || null, customer_notes: notes.trim() || null },
      p_item_prices: data.products.map((product) => ({ position: product.position, rate: Number(prices[product.position]?.rate), discount_pct: Number(prices[product.position]?.discount) || 0, gst_pct: Number(prices[product.position]?.gst) || 0, hsn_sac: prices[product.position]?.hsn.trim() || null })),
    });
    if (saveError) setError(saveError.message); else setDone(true);
    setSaving(false);
  }

  if (loading) return <main className="sales-desk"><p>Loading quotation request…</p></main>;
  if (error && !data) return <main className="sales-desk"><h1>Sales quotation link unavailable</h1><p role="alert">This link may have expired or the request may already be completed.</p></main>;
  if (done) return <main className="sales-desk"><h1>Quotation returned</h1><p>The priced quotation has been sent to Marketing for review.</p></main>;
  if (!data) return null;

  return <main className="sales-desk">
    <header className="sales-desk-header"><div><p className="dashboard-eyebrow">BALA INDUSTRIES · SALES</p><h1>Quotation pricing</h1><p>Complete the pricing details for this Marketing request.</p></div></header>
    {error && <p className="sales-desk-alert error" role="alert">{error}</p>}
    <form onSubmit={submit} className="sales-workspace">
      <div className="sales-workspace-heading"><div><span className="sales-request-tag">MARKETING REQUEST</span><h2>{data.enquiry.customer_name}</h2><p>{[data.enquiry.company_name, data.enquiry.phone, data.enquiry.email].filter(Boolean).join(" · ")}</p></div></div>
      <div className="sales-request-context"><div><small>Request details</small><strong>{data.request.request_details || "No additional notes"}</strong></div><div><small>Delivery location</small><strong>{data.enquiry.location || "Not specified"}</strong></div></div>
      <section className="sales-pricing-section"><div className="sales-section-title"><div><h3>Requested products</h3><p>Enter a unit price for every item.</p></div></div><div className="sales-pricing-table-wrap"><table className="sales-pricing-table"><thead><tr><th>Product</th><th>Quantity</th><th>Unit</th><th>HSN / SAC</th><th>Unit price ₹</th><th>Discount %</th><th>GST %</th></tr></thead><tbody>{data.products.map((product) => { const price = prices[product.position]; return <tr key={product.id}><td><strong>{product.product_name}</strong><small>{[product.requirements, product.description].filter(Boolean).join(" · ")}</small></td><td>{product.quantity || "—"}</td><td>{product.unit || "—"}</td><td><input value={price?.hsn || ""} onChange={(event) => edit(product.position, "hsn", event.target.value)} /></td><td><input type="number" min="0" step="0.01" required value={price?.rate || ""} onChange={(event) => edit(product.position, "rate", event.target.value)} /></td><td><input type="number" min="0" max="100" step="0.01" value={price?.discount || "0"} onChange={(event) => edit(product.position, "discount", event.target.value)} /></td><td><input type="number" min="0" max="100" step="0.01" value={price?.gst || "18"} onChange={(event) => edit(product.position, "gst", event.target.value)} /></td></tr>; })}</tbody></table></div></section>
      <section className="sales-quote-settings"><h3>Quotation details</h3><div className="sales-settings-grid"><label>Tax location<select value={tax} onChange={(event) => setTax(event.target.value as "intra" | "inter")}><option value="intra">Intra-state · CGST + SGST</option><option value="inter">Inter-state · IGST</option></select></label><label>Valid until<input type="date" min={today()} required value={validUntil} onChange={(event) => setValidUntil(event.target.value)} /></label><label>Quotation reference<input value={reference} onChange={(event) => setReference(event.target.value)} /></label><label>Freight ₹<input type="number" min="0" step="0.01" value={freight} onChange={(event) => setFreight(event.target.value)} /></label><label className="sales-settings-wide">Terms and conditions<textarea rows={3} value={terms} onChange={(event) => setTerms(event.target.value)} /></label><label className="sales-settings-wide">Notes for customer<textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} /></label></div></section>
      <aside className="sales-total-box"><p>Subtotal <strong>₹{totals.subtotal.toLocaleString("en-IN")}</strong></p><p>Tax <strong>₹{totals.tax.toLocaleString("en-IN")}</strong></p><p>Freight <strong>₹{(Number(freight) || 0).toLocaleString("en-IN")}</strong></p><h3>Grand total <strong>₹{totals.grandTotal.toLocaleString("en-IN")}</strong></h3></aside>
      <footer className="sales-submit-bar"><span>Returns this priced quote to Marketing.</span><button type="submit" disabled={saving}>{saving ? "Sending…" : "Return quote to Marketing"}</button></footer>
    </form>
  </main>;
}
