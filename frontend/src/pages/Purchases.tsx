import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import type { Product, Purchase, Supplier } from '@/types';

export default function Purchases() {
  const { business } = useAuth();
  const cur = business?.currency_symbol || '$';
  const qc = useQueryClient();

  const [supplierId, setSupplierId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [unitCost, setUnitCost] = useState('');
  const [statusVal, setStatusVal] = useState<'received' | 'pending'>('received');

  const { data: purchases = [], isLoading } = useQuery<Purchase[]>({
    queryKey: ['purchases'],
    queryFn: async () => (await api.get('/purchases')).data,
  });

  const { data: suppliers = [] } = useQuery<Supplier[]>({
    queryKey: ['suppliers'],
    queryFn: async () => (await api.get('/suppliers')).data,
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ['products'],
    queryFn: async () => (await api.get('/products')).data,
  });

  const createPO = useMutation({
    mutationFn: async () =>
      api.post('/purchases', {
        supplier_id: Number(supplierId),
        status: statusVal,
        items: [{ product_id: Number(productId), quantity: Number(quantity), unit_cost: Number(unitCost) }],
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchases'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      setUnitCost('');
    },
  });

  const receivePO = useMutation({
    mutationFn: async (id: number) => api.post(`/purchases/${id}/receive`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchases'] });
      qc.invalidateQueries({ queryKey: ['products'] });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId || !productId) return;
    createPO.mutate();
  };

  const supplierMap = new Map(suppliers.map((s) => [s.id, s.name]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Purchases</h1>
        <p className="text-sm text-muted-foreground">Create purchase orders and receive supplier stock</p>
      </div>

      <form onSubmit={handleSubmit} className="rounded-lg border bg-card p-4 space-y-4">
        <h2 className="font-semibold">New Purchase Order</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select required value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm">
            <option value="">Select Supplier</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select required value={productId} onChange={(e) => setProductId(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm">
            <option value="">Select Product</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input required type="number" min="1" placeholder="Quantity" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" />
          <input required type="number" min="0" step="0.01" placeholder="Unit Cost" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" />
          <select value={statusVal} onChange={(e) => setStatusVal(e.target.value as any)} className="rounded-md border bg-background px-3 py-2 text-sm">
            <option value="received">Received (Update Stock)</option>
            <option value="pending">Pending</option>
          </select>
        </div>
        <button type="submit" className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium">
          Create Purchase
        </button>
      </form>

      <div className="rounded-lg border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50 text-left">
            <tr>
              <th className="p-3 font-medium">Reference</th>
              <th className="p-3 font-medium">Supplier</th>
              <th className="p-3 font-medium">Date</th>
              <th className="p-3 font-medium">Total</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">Loading...</td></tr>
            ) : purchases.length === 0 ? (
              <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">No purchases recorded yet.</td></tr>
            ) : (
              purchases.map((po) => (
                <tr key={po.id} className="border-b last:border-0">
                  <td className="p-3 font-medium">{po.reference_number}</td>
                  <td className="p-3">{supplierMap.get(po.supplier_id) || `#${po.supplier_id}`}</td>
                  <td className="p-3 text-muted-foreground">{new Date(po.purchase_date).toLocaleDateString()}</td>
                  <td className="p-3 font-semibold">{cur}{Number(po.total_amount).toFixed(2)}</td>
                  <td className="p-3 capitalize">{po.status}</td>
                  <td className="p-3 text-right">
                    {po.status === 'pending' && (
                      <button
                        onClick={() => receivePO.mutate(po.id)}
                        className="rounded border px-2.5 py-1 text-xs font-medium hover:bg-accent"
                      >
                        Mark Received
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
