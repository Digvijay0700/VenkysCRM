import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

type Product = {
  id: string;
  name: string;
  category: string;
  description: string | null;
  unit: string;
  stock_quantity: number;
  is_test_stock: boolean;
};

type ProductForm = {
  name: string;
  category: string;
  description: string;
  unit: string;
  stock_quantity: string;
  is_test_stock: boolean;
};

const emptyForm: ProductForm = {
  name: "",
  category: "",
  description: "",
  unit: "units",
  stock_quantity: "0",
  is_test_stock: true,
};

export default function Inventory() {
  const { role } = useAuth();
  const isAdmin = role === "admin";

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ProductForm>(emptyForm);

  async function loadProducts() {
    setLoading(true);
    const { data, error } = await supabase
      .from("products")
      .select("id,name,category,description,unit,stock_quantity,is_test_stock")
      .eq("is_active", true)
      .order("category")
      .order("name");

    if (error) setError(error.message);
    else setProducts((data ?? []) as Product[]);
    setLoading(false);
  }

  useEffect(() => {
    void loadProducts();
  }, []);

  function startAdd() {
    setEditingId(null);
    setForm(emptyForm);
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function startEdit(product: Product) {
    setEditingId(product.id);
    setForm({
      name: product.name,
      category: product.category,
      description: product.description ?? "",
      unit: product.unit,
      stock_quantity: String(product.stock_quantity),
      is_test_stock: product.is_test_stock,
    });
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isAdmin) return;

    const quantity = Number(form.stock_quantity);
    if (!form.name.trim() || !form.category.trim() || !form.unit.trim()) {
      setError("Product name, category and unit are required.");
      return;
    }
    if (!Number.isSafeInteger(quantity) || quantity < 0) {
      setError("Stock must be a non-negative whole number.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    const values = {
      name: form.name.trim(),
      category: form.category.trim(),
      description: form.description.trim() || null,
      unit: form.unit.trim(),
      stock_quantity: quantity,
      is_test_stock: form.is_test_stock,
      updated_at: new Date().toISOString(),
    };

    const result = editingId
      ? await supabase.from("products").update(values).eq("id", editingId)
      : await supabase.from("products").insert(values);

    if (result.error) {
      setError(result.error.message);
    } else {
      setSuccess(editingId ? "Product updated successfully." : "Product added successfully.");
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm);
      await loadProducts();
    }

    setSaving(false);
  }

  async function deactivateProduct(product: Product) {
    if (!isAdmin) return;

    if (!window.confirm(
      `Deactivate "${product.name}"? It will no longer appear when employees create enquiries.`
    )) return;

    setError("");
    setSuccess("");

    const { error } = await supabase
      .from("products")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq("id", product.id);

    if (error) setError(error.message);
    else {
      setSuccess(`${product.name} deactivated.`);
      await loadProducts();
    }
  }

  const filtered = products.filter((product) =>
    [product.name, product.category, product.description ?? ""]
      .some((value) => value.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="enquiries-page">
      <div className="enquiries-heading">
        <div>
          <p className="dashboard-eyebrow">PRODUCT CATALOGUE</p>
          <h1>Inventory</h1>
          <p className="mute">
            {isAdmin ? "Manage products and available stock." : "View available catalogue products and stock."}
          </p>
        </div>
        <div>
          <strong>{products.length} Products</strong>
          {isAdmin && (
            <button className="customer-primary-btn" onClick={startAdd} style={{ marginLeft: 16 }}>
              + Add Product
            </button>
          )}
        </div>
      </div>

      {success && <div className="customer-success">{success}</div>}
      {error && !showForm && <div className="customer-error">{error}</div>}

      {showForm && isAdmin && (
        <section className="customer-form-panel">
          <div className="customer-form-heading">
            <h2>{editingId ? "Edit Product" : "Add New Product"}</h2>
            <button
              type="button"
              className="customer-close-btn"
              onClick={() => setShowForm(false)}
            >
              ×
            </button>
          </div>

          <form className="customer-form" onSubmit={handleSubmit}>
            <label>
              Product Name *
              <input required value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label>
              Category *
              <input required value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })} />
            </label>
            <label>
              Unit *
              <input required value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                placeholder="units, pieces, sets..." />
            </label>
            <label>
              Available Stock *
              <input required type="number" min="0" step="1"
                value={form.stock_quantity}
                onChange={(e) => setForm({ ...form, stock_quantity: e.target.value })} />
            </label>
            <label className="customer-notes-field">
              Description
              <textarea rows={3} value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </label>
            <label>
              Stock Type
              <select value={form.is_test_stock ? "test" : "regular"}
                onChange={(e) => setForm({ ...form, is_test_stock: e.target.value === "test" })}>
                <option value="test">Test Stock</option>
                <option value="regular">Regular Stock</option>
              </select>
            </label>

            {error && <p className="customer-error">{error}</p>}
            <div className="customer-form-actions">
              <button type="button" className="customer-cancel-btn"
                onClick={() => setShowForm(false)}>
                Cancel
              </button>
              <button type="submit" className="customer-primary-btn" disabled={saving}>
                {saving ? "Saving..." : editingId ? "Save Changes" : "Add Product"}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="enquiry-list-panel">
        <p className="enquiry-message">
          TEST INVENTORY — Existing quantities are dummy quantities for CRM testing, not verified warehouse stock.
        </p>
        <div className="enquiry-toolbar">
          <input value={search} onChange={(event) => setSearch(event.target.value)}
            placeholder="Search product or category..." />
        </div>

        {loading ? (
          <p className="mute">Loading inventory...</p>
        ) : filtered.length === 0 ? (
          <p className="mute">No active products found.</p>
        ) : (
          <div className="enquiry-table-wrap">
            <table className="enquiry-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Available Stock</th>
                  <th>Stock Type</th>
                  {isAdmin && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <strong>{product.name}</strong>
                      {product.description && <div className="mute">{product.description}</div>}
                    </td>
                    <td>{product.category}</td>
                    <td>{Number(product.stock_quantity).toLocaleString("en-IN")} {product.unit}</td>
                    <td>{product.is_test_stock ? "Test Stock" : "Regular Stock"}</td>
                    {isAdmin && (
                      <td>
                        <button className="customer-edit-btn" onClick={() => startEdit(product)}>
                          Edit
                        </button>
                        <button className="customer-edit-btn"
                          onClick={() => void deactivateProduct(product)}
                          style={{ marginLeft: 8 }}>
                          Deactivate
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
