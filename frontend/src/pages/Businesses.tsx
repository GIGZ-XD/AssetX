import React, { useState } from 'react';
import { Building2, Check, Plus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';

const BUSINESS_TYPES = [
  'Grocery and general store',
  'Electronics',
  'Clothing and fashion',
  'Hardware',
  'Stationery',
  'Pharmacy',
  'Wholesale',
  'Retail',
  'Other',
];

export default function Businesses() {
  const { business, businesses, switchBusiness, refreshBusiness } = useAuth();
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [businessType, setBusinessType] = useState('Grocery and general store');
  const [customType, setCustomType] = useState('');
  const [city, setCity] = useState('');
  const [currency, setCurrency] = useState('₹');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [description, setDescription] = useState('');
  const [restockingPrefs, setRestockingPrefs] = useState('');
  const [aiInstructions, setAiInstructions] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const finalType = businessType === 'Other' && customType.trim() ? customType.trim() : businessType;
      const res = await api.post('/businesses', {
        name,
        business_type: finalType,
        city: city || null,
        currency_symbol: currency,
        timezone,
        description: description || null,
        restocking_preferences: restockingPrefs || null,
        ai_instructions: aiInstructions || null,
      });
      await refreshBusiness();
      await switchBusiness(res.data.id);
      setShowForm(false);
      setName('');
      setDescription('');
      setRestockingPrefs('');
      setAiInstructions('');
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to create business');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Building2 className="h-6 w-6 text-primary" />
            Manage Businesses
          </h1>
          <p className="text-sm text-muted-foreground">
            Create and switch between independent shops with isolated inventory, ML models, and AI context
          </p>
        </div>
        <button
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium"
        >
          <Plus className="h-4 w-4" /> Create New Business
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="rounded-lg border bg-card p-5 space-y-4">
          <h2 className="font-semibold">New Business Profile</h2>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              required
              placeholder="Business Name *"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
            <select
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            >
              {BUSINESS_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            {businessType === 'Other' && (
              <input
                placeholder="Custom Business Type"
                value={customType}
                onChange={(e) => setCustomType(e.target.value)}
                className="rounded-md border bg-background px-3 py-2 text-sm"
              />
            )}
            <input
              placeholder="City / Location"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="Currency (e.g. ₹, $)"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="Timezone (e.g. Asia/Kolkata)"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Business Description (what you sell, customer demographics, restocking patterns...)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              placeholder="Optional Restocking Preferences"
              value={restockingPrefs}
              onChange={(e) => setRestockingPrefs(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
            <input
              placeholder="Optional AI Assistant Instructions"
              value={aiInstructions}
              onChange={(e) => setAiInstructions(e.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Create & Switch'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="rounded-md border px-4 py-2 text-sm">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {businesses.map((b) => {
          const isActive = b.id === business?.id;
          return (
            <div
              key={b.id}
              className={`rounded-lg border bg-card p-4 space-y-3 ${isActive ? 'border-primary ring-1 ring-primary' : ''}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{b.name}</h3>
                  <p className="text-xs text-muted-foreground">
                    {b.business_type} {b.city ? `· ${b.city}` : ''} · {b.currency_symbol}
                  </p>
                </div>
                {isActive && (
                  <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-primary/15 text-primary font-medium">
                    <Check className="h-3 w-3" /> Active
                  </span>
                )}
              </div>
              {b.description && <p className="text-xs text-muted-foreground line-clamp-2">{b.description}</p>}
              {!isActive && (
                <button
                  onClick={() => switchBusiness(b.id)}
                  className="w-full rounded-md border py-1.5 text-xs font-medium hover:bg-accent"
                >
                  Switch to this Business
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
