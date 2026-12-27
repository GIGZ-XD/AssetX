import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Archive, Pencil, X } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import type { Category, Product, Supplier } from '@/types';

export default function Products() {
  const { business } = useAuth();
  const cur = business?.currency_symbol || '$';
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [sortByCategory, setSortByCategory] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [currentStock, setCurrentStock] = useState('0');
  const [minThreshold, setMinThreshold] = useState('5');
  const [newCategory, setNewCategory] = useState('');
  const [categoryMsg, setCategoryMsg] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Edit modal state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editName, setEditName] = useState('');
  const [editSku, setEditSku] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editSupplierId, setEditSupplierId] = useState('');
  const [editBarcode, setEditBarcode] = useState('');
  const [editUnit, setEditUnit] = useState('pcs');
  const [editPurchasePrice, setEditPurchasePrice] = useState('');
  const [editSellingPrice, setEditSellingPrice] = useState('');
  const [editMinThreshold, setEditMinThreshold] = useState('5');
  const [editArchived, setEditArchived] = useState(false);
  const [editError, setEditError] = useState('');

  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setEditName(p.name);
    setEditSku(p.sku);
    setEditCategoryId(p.category_id ? String(p.category_id) : '');
    setEditSupplierId(p.supplier_id ? String(p.supplier_id) : '');
    setEditBarcode(p.barcode || '');
    setEditUnit(p.unit || 'pcs');
    setEditPurchasePrice(String(p.purchase_price));
    setEditSellingPrice(String(p.selling_price));
    setEditMinThreshold(String(p.min_stock_threshold));
    setEditArchived(p.is_archived);
    setEditError('');
  };

  useEffect(() => {
    if (!editingProduct) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingProduct(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingProduct]);

  const { data: products = [], isLoading } = useQuery<Product[]>({
    queryKey: ['products', search],
    queryFn: async () => (await api.get('/products', { params: search ? { search } : {} })).data,
  });

  const { data: categories = [] } = useQuery<Category[]>({
    queryKey: ['categories'],
    queryFn: async () => (await api.get('/products/categories')).data,
  });

  const { data: suppliers = [] } = useQuery<Supplier[]>({
    queryKey: ['suppliers'],
    queryFn: async () => (await api.get('/suppliers')).data,
  });

  const createProduct = useMutation({
    mutationFn: async () =>
      api.post('/products', {
        name,
        sku,
        category_id: categoryId ? Number(categoryId) : null,
        supplier_id: supplierId ? Number(supplierId) : null,
        purchase_price: Number(purchasePrice),
        selling_price: Number(sellingPrice),
        current_stock: Number(currentStock),
        min_stock_threshold: Number(minThreshold),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['products'] });
      setShowForm(false);
      setName('');
      setSku('');
      setPurchasePrice('');
      setSellingPrice('');
      setCurrentStock('0');
      setError('');
    },
    onError: (err: any) => setError(err.response?.data?.detail || 'Failed to create product'),
  });

  const createCategory = useMutation({
    mutationFn: async () => api.post('/products/categories', { name: newCategory.trim() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['categories'] });
      setCategoryMsg(`Category "${newCategory.trim()}" added.`);
      setNewCategory('');
      setTimeout(() => setCategoryMsg(''), 3000);
    },
    onError: (err: any) => {
      const detail = err.response?.data?.detail;
      const msg = Array.isArray(detail)
        ? detail.map((d: any) => d.msg).join(', ')
        : typeof detail === 'string'
        ? detail
        : 'Failed to add category';
      setCategoryMsg(msg);
    },
  });

  const archiveProduct = useMutation({
    mutationFn: async (id: number) => api.delete(`/products/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['products'] }),
  });

  const updateProduct = useMutation({
    mutationFn: async () => {
      if (!editingProduct) return;
      return api.put(`/products/${editingProduct.id}`, {
        name: editName.trim(),
        sku: editSku.trim(),
        category_id: editCategoryId ? Number(editCategoryId) : null,
        supplier_id: editSupplierId ? Number(editSupplierId) : null,
        barcode: editBarcode.trim() || null,
        unit: editUnit.trim() || 'pcs',
        purchase_price: Number(editPurchasePrice),
        selling_price: Number(editSellingPrice),
        min_stock_threshold: Number(editMinThreshold),
        is_archived: editArchived,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      qc.invalidateQueries({ queryKey: ['categories'] });
      setSuccessMsg(`Updated "${editName.trim()}" successfully.`);
      setTimeout(() => setSuccessMsg(''), 3000);
      setEditingProduct(null);
      setEditError('');
    },
    onError: (err: any) => {
      const detail = err.response?.data?.detail;
      setEditError(typeof detail === 'string' ? detail : 'Failed to update product');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createProduct.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Products</h1>
          <p className="text-sm text-muted-foreground">Manage your product catalog, pricing, and stock thresholds</p>
        </div>
        <button
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          Add Product
        </button>
      </div>

      {successMsg && (
        <div className="rounded-md bg-emerald-500/10 border border-emerald-500/30 p-3 text-sm text-emerald-600">
          {successMsg}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="rounded-lg border bg-card p-4 space-y-4">
          <h2 className="font-semibold">New Product</h2>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              required
              placeholder="Product Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="SKU (e.g. SKU-001)"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            >
              <option value="">Select Category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            >
              <option value="">Select Supplier</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <input
              required
              type="number"
              step="0.01"
              min="0"
              placeholder="Purchase Price"
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
            <input
              required
              type="number"
              step="0.01"
              min="0"
              placeholder="Selling Price"
              value={sellingPrice}
              onChange={(e) => setSellingPrice(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
            <input
              required
              type="number"
              min="0"
              placeholder="Initial Stock"
              value={currentStock}
              onChange={(e) => setCurrentStock(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
            <input
              required
              type="number"
              min="0"
              placeholder="Min Stock Threshold"
              value={minThreshold}
              onChange={(e) => setMinThreshold(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={createProduct.isPending}
              className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium"
            >
              Save Product
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-md border px-4 py-2 text-sm"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="flex flex-wrap gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search by name, SKU, or barcode..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-md border bg-card pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="rounded-md border bg-card px-3 py-2 text-sm"
          >
            <option value="all">All Categories</option>
            <option value="unassigned">Unassigned</option>
            {categories.map((c) => (
              <option key={c.id} value={String(c.id)}>{c.name}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSortByCategory((s) => !s)}
            className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
              sortByCategory ? 'bg-primary text-primary-foreground border-primary' : 'bg-card hover:bg-accent'
            }`}
          >
            Sort by Category
          </button>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newCategory.trim().length >= 2) {
                createCategory.mutate();
              } else {
                setCategoryMsg('Category name must be at least 2 characters.');
              }
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              placeholder="New category..."
              value={newCategory}
              onChange={(e) => {
                setNewCategory(e.target.value);
                if (categoryMsg) setCategoryMsg('');
              }}
              className="rounded-md border bg-card px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={createCategory.isPending}
              className="rounded-md bg-secondary text-secondary-foreground border px-3 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50"
            >
              {createCategory.isPending ? 'Adding...' : 'Add Category'}
            </button>
          </form>
          {categoryMsg && <p className="text-xs text-muted-foreground">{categoryMsg}</p>}
          {categories.length > 0 && (
            <div className="flex flex-wrap gap-1.5 justify-end">
              {categories.map((c) => (
                <span key={c.id} className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                  {c.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-lg border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50 text-left">
            <tr>
              <th className="p-3 font-medium">Product</th>
              <th className="p-3 font-medium">SKU</th>
              <th className="p-3 font-medium">Category</th>
              <th className="p-3 font-medium">Cost</th>
              <th className="p-3 font-medium">Price</th>
              <th className="p-3 font-medium">Stock</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={8} className="p-4 text-center text-muted-foreground">Loading...</td></tr>
            ) : products.length === 0 ? (
              <tr><td colSpan={8} className="p-4 text-center text-muted-foreground">No products found.</td></tr>
            ) : (
              (() => {
                const catMap = new Map(categories.map((c) => [c.id, c.name]));
                let filtered = products.filter((p) => {
                  if (selectedCategory === 'unassigned') return !p.category_id;
                  if (selectedCategory !== 'all') return String(p.category_id) === selectedCategory;
                  return true;
                });
                if (sortByCategory) {
                  filtered = [...filtered].sort((a, b) => {
                    const ca = a.category_id ? catMap.get(a.category_id) || '' : 'zzz';
                    const cb = b.category_id ? catMap.get(b.category_id) || '' : 'zzz';
                    return ca.localeCompare(cb) || a.name.localeCompare(b.name);
                  });
                }
                return filtered.map((p) => {
                  const isLow = p.current_stock <= p.min_stock_threshold;
                  const catName = p.category_id ? catMap.get(p.category_id) || 'Unassigned' : 'Unassigned';
                  return (
                    <tr key={p.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="p-3 font-medium">{p.name}</td>
                      <td className="p-3 text-muted-foreground">{p.sku}</td>
                      <td className="p-3 text-muted-foreground">{catName}</td>
                    <td className="p-3">{cur}{Number(p.purchase_price).toFixed(2)}</td>
                    <td className="p-3">{cur}{Number(p.selling_price).toFixed(2)}</td>
                    <td className="p-3 font-semibold">{p.current_stock} {p.unit}</td>
                    <td className="p-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                          p.current_stock === 0
                            ? 'bg-destructive/15 text-destructive'
                            : isLow
                            ? 'bg-amber-500/15 text-amber-600'
                            : 'bg-emerald-500/15 text-emerald-600'
                        }`}
                      >
                        {p.current_stock === 0 ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                      </span>
                    </td>
                    <td className="p-3 text-right space-x-1">
                      <button
                        onClick={() => openEditModal(p)}
                        title="Edit product"
                        className="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => archiveProduct.mutate(p.id)}
                        title="Archive product"
                        className="p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                      >
                        <Archive className="h-4 w-4" />
                      </button>
                    </td>
                    </tr>
                  );
                });
              })()
            )}
          </tbody>
        </table>
      </div>

      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-lg border bg-card p-5 shadow-lg space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Edit Product</h2>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1 rounded hover:bg-accent"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editError && (
              <div className="rounded bg-destructive/10 border border-destructive/30 p-2.5 text-xs text-destructive">
                {editError}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateProduct.mutate();
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Product Name</label>
                  <input required value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">SKU</label>
                  <input required value={editSku} onChange={(e) => setEditSku(e.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Category</label>
                  <select value={editCategoryId} onChange={(e) => setEditCategoryId(e.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm">
                    <option value="">Unassigned</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Supplier</label>
                  <select value={editSupplierId} onChange={(e) => setEditSupplierId(e.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm">
                    <option value="">Unassigned</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Barcode</label>
                  <input value={editBarcode} onChange={(e) => setEditBarcode(e.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Unit</label>
                  <input required value={editUnit} onChange={(e) => setEditUnit(e.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Cost Price</label>
                  <input required type="number" step="0.01" min="0" value={editPurchasePrice} onChange={(e) => setEditPurchasePrice(e.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Selling Price</label>
                  <input required type="number" step="0.01" min="0" value={editSellingPrice} onChange={(e) => setEditSellingPrice(e.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Min Stock Threshold</label>
                  <input required type="number" min="0" value={editMinThreshold} onChange={(e) => setEditMinThreshold(e.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Current Stock (Read-only)</label>
                  <input disabled value={`${editingProduct.current_stock} ${editingProduct.unit}`} className="w-full rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground" />
                  <p className="text-[11px] text-muted-foreground mt-0.5">Use the Inventory page to adjust stock.</p>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs pt-1">
                <input type="checkbox" checked={editArchived} onChange={(e) => setEditArchived(e.target.checked)} />
                <span>Archive this product</span>
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button type="button" onClick={() => setEditingProduct(null)} className="rounded-md border px-4 py-2 text-sm">
                  Cancel
                </button>
                <button type="submit" disabled={updateProduct.isPending} className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium disabled:opacity-50">
                  {updateProduct.isPending ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
