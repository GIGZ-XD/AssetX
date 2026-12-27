import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Ban } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/context/AuthContext';

const CATEGORIES = [
  'Rent',
  'Electricity',
  'Salaries',
  'Transportation',
  'Packaging',
  'Maintenance',
  'Internet',
  'Marketing',
  'Payment processing fees',
  'Other',
];

export default function Expenses() {
  const { business } = useAuth();
  const bizId = business?.id ?? 0;
  const cur = business?.currency_symbol || '₹';
  const qc = useQueryClient();

  const [category, setCategory] = useState('Rent');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [filterCategory, setFilterCategory] = useState('');

  const { data: expenses = [], isLoading } = useQuery<any[]>({
    queryKey: ['expenses', bizId, filterCategory],
    queryFn: async () =>
      (await api.get('/expenses', { params: filterCategory ? { category: filterCategory } : {} })).data,
  });

  const createExpense = useMutation({
    mutationFn: async () =>
      api.post('/expenses', {
        category,
        description,
        amount: Number(amount),
        payment_method: paymentMethod,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['insights-performance'] });
      setDescription('');
      setAmount('');
    },
  });

  const voidExpense = useMutation({
    mutationFn: async (id: number) => api.post(`/expenses/${id}/void`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['insights-performance'] });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || !amount) return;
    createExpense.mutate();
  };

  const total = expenses.reduce((sum, e) => sum + Number(e.amount), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Expenses</h1>
          <p className="text-sm text-muted-foreground">
            Track operating expenses separately from inventory COGS
          </p>
        </div>
        <div className="rounded-md border bg-card px-4 py-2 text-sm">
          Total Active: <span className="font-bold">{cur}{total.toFixed(2)}</span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="rounded-lg border bg-card p-4 space-y-3">
        <h2 className="font-semibold text-sm">Record Operating Expense</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm">
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input required placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" />
          <input required type="number" step="0.01" min="0.01" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" />
          <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm">
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="upi">UPI</option>
            <option value="bank_transfer">Bank Transfer</option>
          </select>
        </div>
        <button type="submit" disabled={createExpense.isPending} className="inline-flex items-center gap-1.5 rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium">
          <Plus className="h-4 w-4" /> Add Expense
        </button>
      </form>

      <div className="flex items-center gap-2">
        <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} className="rounded-md border bg-card px-3 py-2 text-sm">
          <option value="">All Categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div className="rounded-lg border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50 text-left">
            <tr>
              <th className="p-3 font-medium">Date</th>
              <th className="p-3 font-medium">Category</th>
              <th className="p-3 font-medium">Description</th>
              <th className="p-3 font-medium">Payment</th>
              <th className="p-3 font-medium">Amount</th>
              <th className="p-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">Loading...</td></tr>
            ) : expenses.length === 0 ? (
              <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">No expenses recorded yet.</td></tr>
            ) : (
              expenses.map((e) => (
                <tr key={e.id} className="border-b last:border-0">
                  <td className="p-3 text-muted-foreground">{new Date(e.expense_date).toLocaleDateString()}</td>
                  <td className="p-3">{e.category}</td>
                  <td className="p-3 font-medium">{e.description}</td>
                  <td className="p-3 capitalize">{e.payment_method}</td>
                  <td className="p-3 font-semibold">{cur}{Number(e.amount).toFixed(2)}</td>
                  <td className="p-3 text-right">
                    <button
                      onClick={() => voidExpense.mutate(e.id)}
                      title="Void expense"
                      className="p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                    >
                      <Ban className="h-4 w-4" />
                    </button>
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
