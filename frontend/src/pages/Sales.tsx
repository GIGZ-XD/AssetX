import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import type { Sale } from '@/types';

export default function Sales() {
  const { business } = useAuth();
  const cur = business?.currency_symbol || '$';
  const [search, setSearch] = useState('');

  const { data: sales = [], isLoading } = useQuery<Sale[]>({
    queryKey: ['sales', search],
    queryFn: async () => (await api.get('/sales', { params: search ? { search } : {} })).data,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Sales History</h1>
        <p className="text-sm text-muted-foreground">Search invoices and review completed transactions</p>
      </div>

      <div className="relative max-w-sm">
        <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
        <input
          type="text"
          placeholder="Search invoice number..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-md border bg-card pl-9 pr-3 py-2 text-sm"
        />
      </div>

      <div className="rounded-lg border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50 text-left">
            <tr>
              <th className="p-3 font-medium">Invoice</th>
              <th className="p-3 font-medium">Date</th>
              <th className="p-3 font-medium">Items</th>
              <th className="p-3 font-medium">Payment</th>
              <th className="p-3 font-medium">Total</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium text-right">Invoices</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={7} className="p-4 text-center text-muted-foreground">Loading...</td></tr>
            ) : sales.length === 0 ? (
              <tr><td colSpan={7} className="p-4 text-center text-muted-foreground">No sales recorded yet.</td></tr>
            ) : (
              sales.map((s) => (
                <tr key={s.id} className="border-b last:border-0">
                  <td className="p-3 font-medium">{s.invoice_number}</td>
                  <td className="p-3 text-muted-foreground">{new Date(s.sale_date).toLocaleString()}</td>
                  <td className="p-3">{s.items.reduce((sum, i) => sum + i.quantity, 0)}</td>
                  <td className="p-3 capitalize">{s.payment_method}</td>
                  <td className="p-3 font-semibold">{cur}{Number(s.total_amount).toFixed(2)}</td>
                  <td className="p-3 capitalize">{s.status}</td>
                  <td className="p-3 text-right space-x-1">
                    <button
                      onClick={async () => {
                        const res = await api.get(`/invoices/${s.id}/customer/pdf?paper=a4`, { responseType: 'blob' });
                        window.open(window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' })), '_blank');
                      }}
                      className="rounded border px-2 py-1 text-xs hover:bg-accent"
                    >
                      Receipt
                    </button>
                    <button
                      onClick={async () => {
                        const res = await api.get(`/invoices/${s.id}/owner/pdf`, { responseType: 'blob' });
                        window.open(window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' })), '_blank');
                      }}
                      className="rounded border px-2 py-1 text-xs hover:bg-accent"
                    >
                      Owner PDF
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
