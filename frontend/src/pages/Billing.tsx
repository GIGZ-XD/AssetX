import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Trash2, Printer, CheckCircle2 } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import type { Product, Sale } from '@/types';

interface CartItem {
  product: Product;
  quantity: number;
}

export default function Billing() {
  const { business } = useAuth();
  const cur = business?.currency_symbol || '$';
  const taxRate = Number(business?.default_tax_rate || 0);
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discount, setDiscount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'upi' | 'bank_transfer'>('cash');
  const [lastSale, setLastSale] = useState<Sale | null>(null);
  const [error, setError] = useState('');

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ['products', search],
    queryFn: async () => (await api.get('/products', { params: search ? { search } : {} })).data,
  });

  const addToCart = (product: Product) => {
    if (product.current_stock <= 0) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.current_stock) return prev;
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateQty = (productId: number, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((i) => i.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((i) =>
        i.product.id === productId
          ? { ...i, quantity: Math.min(qty, i.product.current_stock) }
          : i
      )
    );
  };

  const subtotal = cart.reduce((sum, i) => sum + Number(i.product.selling_price) * i.quantity, 0);
  const discNum = Math.min(Number(discount) || 0, subtotal);
  const taxable = subtotal - discNum;
  const tax = taxable * (taxRate / 100);
  const total = taxable + tax;

  const checkout = useMutation({
    mutationFn: async () =>
      (
        await api.post('/sales', {
          items: cart.map((i) => ({ product_id: i.product.id, quantity: i.quantity })),
          discount_amount: discNum,
          payment_method: paymentMethod,
        })
      ).data,
    onSuccess: (sale: Sale) => {
      setLastSale(sale);
      setCart([]);
      setDiscount('0');
      setError('');
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
    onError: (err: any) => setError(err.response?.data?.detail || 'Checkout failed'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Billing / Point of Sale</h1>
        <p className="text-sm text-muted-foreground">Fast local checkout with automatic stock deduction</p>
      </div>

      {lastSale && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <div>
              <p className="font-semibold text-sm">Sale Completed: {lastSale.invoice_number}</p>
              <p className="text-xs text-muted-foreground">
                Total: {cur}{Number(lastSale.total_amount).toFixed(2)} ({lastSale.payment_method})
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={async () => {
                const res = await api.get(`/invoices/${lastSale.id}/customer/pdf?paper=a4`, { responseType: 'blob' });
                const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
                window.open(url, '_blank');
              }}
              className="inline-flex items-center gap-1.5 rounded-md border bg-card px-3 py-1.5 text-xs font-medium"
            >
              <Printer className="h-3.5 w-3.5" /> Customer Receipt (A4 PDF)
            </button>
            <button
              onClick={async () => {
                const res = await api.get(`/invoices/${lastSale.id}/customer/pdf?paper=thermal`, { responseType: 'blob' });
                const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
                window.open(url, '_blank');
              }}
              className="inline-flex items-center gap-1.5 rounded-md border bg-card px-3 py-1.5 text-xs font-medium"
            >
              80mm Thermal
            </button>
            <button
              onClick={async () => {
                const res = await api.get(`/invoices/${lastSale.id}/owner/pdf`, { responseType: 'blob' });
                const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
                window.open(url, '_blank');
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-xs font-medium"
            >
              Owner Invoice PDF
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="relative">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search products by name, SKU, or barcode..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-md border bg-card pl-9 pr-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {products.map((p) => (
              <button
                key={p.id}
                disabled={p.current_stock <= 0}
                onClick={() => addToCart(p)}
                className="text-left rounded-lg border bg-card p-3 hover:border-primary transition-colors disabled:opacity-50"
              >
                <p className="font-medium text-sm truncate">{p.name}</p>
                <p className="text-xs text-muted-foreground">SKU: {p.sku}</p>
                <div className="mt-2 flex items-center justify-between">
                  <span className="font-semibold text-sm">{cur}{Number(p.selling_price).toFixed(2)}</span>
                  <span className="text-xs text-muted-foreground">Stock: {p.current_stock}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-lg border bg-card p-4 flex flex-col justify-between space-y-4 h-fit">
          <div className="space-y-3">
            <h2 className="font-semibold">Current Cart</h2>
            {error && <p className="text-xs text-destructive">{error}</p>}
            {cart.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">Click a product to add to cart</p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {cart.map((item) => (
                  <div key={item.product.id} className="flex items-center justify-between gap-2 text-sm border-b pb-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">{item.product.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {cur}{Number(item.product.selling_price).toFixed(2)} each
                      </p>
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={item.product.current_stock}
                      value={item.quantity}
                      onChange={(e) => updateQty(item.product.id, Number(e.target.value))}
                      className="w-16 rounded border bg-background px-2 py-1 text-xs text-center"
                    />
                    <button
                      onClick={() => updateQty(item.product.id, 0)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t pt-3 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span>{cur}{subtotal.toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Discount ({cur})</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-24 rounded border bg-background px-2 py-1 text-xs text-right"
              />
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Tax ({taxRate}%)</span>
              <span>{cur}{tax.toFixed(2)}</span>
            </div>
            <div className="flex justify-between font-bold text-base pt-2 border-t">
              <span>Total</span>
              <span>{cur}{total.toFixed(2)}</span>
            </div>

            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as any)}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm mt-2"
            >
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>

            <button
              disabled={cart.length === 0 || checkout.isPending}
              onClick={() => checkout.mutate()}
              className="w-full rounded-md bg-primary text-primary-foreground py-2.5 text-sm font-medium hover:opacity-90 disabled:opacity-50 mt-2"
            >
              {checkout.isPending ? 'Processing...' : 'Complete Sale'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
