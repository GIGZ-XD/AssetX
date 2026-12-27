import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api } from '@/services/api';
import type { Supplier } from '@/types';

export default function Suppliers() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [leadTime, setLeadTime] = useState('3');

  const { data: suppliers = [], isLoading } = useQuery<Supplier[]>({
    queryKey: ['suppliers'],
    queryFn: async () => (await api.get('/suppliers')).data,
  });

  const createSupplier = useMutation({
    mutationFn: async () =>
      api.post('/suppliers', {
        name,
        contact_person: contact || null,
        phone: phone || null,
        email: email || null,
        lead_time_days: Number(leadTime),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      setName('');
      setContact('');
      setPhone('');
      setEmail('');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createSupplier.mutate();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Suppliers</h1>
        <p className="text-sm text-muted-foreground">Manage vendor contacts and lead times</p>
      </div>

      <form onSubmit={handleSubmit} className="rounded-lg border bg-card p-4 space-y-4">
        <h2 className="font-semibold">Add Supplier</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input required placeholder="Supplier Name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" />
          <input placeholder="Contact Person" value={contact} onChange={(e) => setContact(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" />
          <input placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" />
          <input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" />
          <input type="number" min="0" placeholder="Lead Time (days)" value={leadTime} onChange={(e) => setLeadTime(e.target.value)} className="rounded-md border bg-background px-3 py-2 text-sm" />
        </div>
        <button type="submit" className="inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium">
          <Plus className="h-4 w-4" /> Add Supplier
        </button>
      </form>

      <div className="rounded-lg border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50 text-left">
            <tr>
              <th className="p-3 font-medium">Name</th>
              <th className="p-3 font-medium">Contact</th>
              <th className="p-3 font-medium">Phone</th>
              <th className="p-3 font-medium">Email</th>
              <th className="p-3 font-medium">Lead Time</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">Loading...</td></tr>
            ) : suppliers.length === 0 ? (
              <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">No suppliers yet.</td></tr>
            ) : (
              suppliers.map((s) => (
                <tr key={s.id} className="border-b last:border-0">
                  <td className="p-3 font-medium">{s.name}</td>
                  <td className="p-3">{s.contact_person || '-'}</td>
                  <td className="p-3">{s.phone || '-'}</td>
                  <td className="p-3">{s.email || '-'}</td>
                  <td className="p-3">{s.lead_time_days} days</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
