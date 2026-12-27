import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuth } from '@/context/AuthContext';

export default function Settings() {
  const { business, refreshBusiness } = useAuth();
  const [name, setName] = useState(business?.name || '');
  const [currency, setCurrency] = useState(business?.currency_symbol || '$');
  const [taxRate, setTaxRate] = useState(String(business?.default_tax_rate ?? 0));
  const [address, setAddress] = useState(business?.address || '');
  const [phone, setPhone] = useState(business?.phone || '');
  const [saved, setSaved] = useState(false);

  const updateBiz = useMutation({
    mutationFn: async () =>
      api.put('/auth/business', {
        name,
        currency_symbol: currency,
        default_tax_rate: Number(taxRate),
        address: address || null,
        phone: phone || null,
      }),
    onSuccess: async () => {
      await refreshBusiness();
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateBiz.mutate();
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Configure your local business profile and tax defaults</p>
      </div>

      <form onSubmit={handleSubmit} className="rounded-lg border bg-card p-6 space-y-4">
        {saved && (
          <div className="rounded-md bg-emerald-500/10 border border-emerald-500/30 p-3 text-sm text-emerald-600">
            Business profile updated.
          </div>
        )}
        <div>
          <label className="block text-sm font-medium mb-1">Business Name</label>
          <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Currency Symbol</label>
            <input required value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Default Tax Rate (%)</label>
            <input type="number" step="0.01" min="0" max="100" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Phone</label>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Address</label>
          <textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={2} className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
        </div>
        <button type="submit" disabled={updateBiz.isPending} className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium">
          Save Settings
        </button>
      </form>
    </div>
  );
}
