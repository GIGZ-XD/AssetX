import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import type { ProductPerformanceItem } from '@/types';

export default function Reports() {
  const { business } = useAuth();
  const cur = business?.currency_symbol || '$';

  const { data: slowProducts = [] } = useQuery<ProductPerformanceItem[]>({
    queryKey: ['slow-products'],
    queryFn: async () => (await api.get('/analytics/slow-products?limit=10')).data,
  });

  const downloadReport = async (type: 'inventory' | 'sales', format: 'csv' | 'pdf') => {
    const res = await api.get(`/analytics/export/${type}?format=${format}`, {
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${type}_report.${format}`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reports & Exports</h1>
        <p className="text-sm text-muted-foreground">Generate local CSV and PDF business reports</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-lg border bg-card p-5 space-y-3">
          <h2 className="font-semibold">Inventory Valuation & Stock Report</h2>
          <p className="text-sm text-muted-foreground">
            Export all active products, current stock levels, minimum thresholds, and pricing.
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => downloadReport('inventory', 'csv')}
              className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-accent"
            >
              <Download className="h-4 w-4" /> Export CSV
            </button>
            <button
              onClick={() => downloadReport('inventory', 'pdf')}
              className="inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-3 py-2 text-sm font-medium"
            >
              <Download className="h-4 w-4" /> Export PDF
            </button>
          </div>
        </div>

        <div className="rounded-lg border bg-card p-5 space-y-3">
          <h2 className="font-semibold">Sales & Revenue Report</h2>
          <p className="text-sm text-muted-foreground">
            Export completed invoices, discounts, taxes, and payment methods.
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => downloadReport('sales', 'csv')}
              className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-accent"
            >
              <Download className="h-4 w-4" /> Export CSV
            </button>
            <button
              onClick={() => downloadReport('sales', 'pdf')}
              className="inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-3 py-2 text-sm font-medium"
            >
              <Download className="h-4 w-4" /> Export PDF
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-lg border bg-card p-4">
        <h2 className="font-semibold mb-3">Slow-Moving Products</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left">
              <tr>
                <th className="p-2.5 font-medium">Product</th>
                <th className="p-2.5 font-medium">SKU</th>
                <th className="p-2.5 font-medium">Units Sold</th>
                <th className="p-2.5 font-medium">Revenue</th>
                <th className="p-2.5 font-medium">Current Stock</th>
              </tr>
            </thead>
            <tbody>
              {slowProducts.map((p) => (
                <tr key={p.product_id} className="border-b last:border-0">
                  <td className="p-2.5 font-medium">{p.name}</td>
                  <td className="p-2.5 text-muted-foreground">{p.sku}</td>
                  <td className="p-2.5">{p.total_sold}</td>
                  <td className="p-2.5">{cur}{Number(p.total_revenue).toFixed(2)}</td>
                  <td className="p-2.5">{p.current_stock}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
