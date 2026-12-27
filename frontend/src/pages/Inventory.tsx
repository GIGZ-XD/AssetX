import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import type { InventoryMovement, Product } from '@/types';

export default function Inventory() {
  const qc = useQueryClient();
  const [productId, setProductId] = useState('');
  const [movementType, setMovementType] = useState<'addition' | 'reduction' | 'adjustment' | 'damaged'>('addition');
  const [quantity, setQuantity] = useState('1');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ['products'],
    queryFn: async () => (await api.get('/products')).data,
  });

  const { data: movements = [], isLoading } = useQuery<InventoryMovement[]>({
    queryKey: ['inventory-movements'],
    queryFn: async () => (await api.get('/inventory/movements?limit=100')).data,
  });

  const adjustMutation = useMutation({
    mutationFn: async () =>
      api.post('/inventory/adjust', {
        product_id: Number(productId),
        movement_type: movementType,
        quantity: Number(quantity),
        notes: notes || null,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory-movements'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      setNotes('');
      setError('');
    },
    onError: (err: any) => setError(err.response?.data?.detail || 'Adjustment failed'),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId) return;
    adjustMutation.mutate();
  };

  const productMap = new Map(products.map((p) => [p.id, p]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Inventory & Stock Movements</h1>
        <p className="text-sm text-muted-foreground">Adjust stock levels and review the complete audit trail</p>
      </div>

      <form onSubmit={handleSubmit} className="rounded-lg border bg-card p-4 space-y-4">
        <h2 className="font-semibold">Stock Adjustment</h2>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            required
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            className="rounded-md border bg-background px-3 py-2 text-sm"
          >
            <option value="">Select Product</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (Stock: {p.current_stock})
              </option>
            ))}
          </select>
          <select
            value={movementType}
            onChange={(e) => setMovementType(e.target.value as any)}
            className="rounded-md border bg-background px-3 py-2 text-sm"
          >
            <option value="addition">Addition (+)</option>
            <option value="reduction">Reduction (-)</option>
            <option value="damaged">Damaged / Lost (-)</option>
            <option value="adjustment">Set Exact Stock (=)</option>
          </select>
          <input
            required
            type="number"
            min="1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="Quantity"
            className="rounded-md border bg-background px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Reason / Notes"
            className="rounded-md border bg-background px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={adjustMutation.isPending}
          className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90"
        >
          Record Movement
        </button>
      </form>

      <div className="rounded-lg border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50 text-left">
            <tr>
              <th className="p-3 font-medium">Date</th>
              <th className="p-3 font-medium">Product</th>
              <th className="p-3 font-medium">Type</th>
              <th className="p-3 font-medium">Change</th>
              <th className="p-3 font-medium">Before → After</th>
              <th className="p-3 font-medium">Notes</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">Loading...</td></tr>
            ) : movements.length === 0 ? (
              <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">No movements recorded yet.</td></tr>
            ) : (
              movements.map((m) => (
                <tr key={m.id} className="border-b last:border-0">
                  <td className="p-3 text-muted-foreground">{new Date(m.created_at).toLocaleString()}</td>
                  <td className="p-3 font-medium">{productMap.get(m.product_id)?.name || `#${m.product_id}`}</td>
                  <td className="p-3 capitalize">{m.movement_type}</td>
                  <td className={`p-3 font-semibold ${m.quantity_change >= 0 ? 'text-emerald-600' : 'text-destructive'}`}>
                    {m.quantity_change >= 0 ? `+${m.quantity_change}` : m.quantity_change}
                  </td>
                  <td className="p-3">{m.stock_before} → {m.stock_after}</td>
                  <td className="p-3 text-muted-foreground">{m.notes || '-'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
