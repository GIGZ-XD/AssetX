import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Archive } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import type { Category, Product, Supplier } from '@/types';

export default function Products() {
  const { business } = useAuth();
  const cur = business?.currency_symbol || '$';
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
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
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search by name, SKU, or barcode..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-md border bg-card pl-9 pr-3 py-2 text-sm"
          />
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
              <th className="p-3 font-medium">Cost</th>
              <th className="p-3 font-medium">Price</th>
              <th className="p-3 font-medium">Stock</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={7} className="p-4 text-center text-muted-foreground">Loading...</td></tr>
            ) : products.length === 0 ? (
              <tr><td colSpan={7} className="p-4 text-center text-muted-foreground">No products found.</td></tr>
            ) : (
              products.map((p) => {
                const isLow = p.current_stock <= p.min_stock_threshold;
                return (
                  <tr key={p.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="p-3 font-medium">{p.name}</td>
                    <td className="p-3 text-muted-foreground">{p.sku}</td>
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
                    <td className="p-3 text-right">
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
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
