import React, { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Send, Upload, CheckCircle2, XCircle, FileSpreadsheet, AlertTriangle } from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import type { Category, Product } from '@/types';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  actionId?: string;
  preview?: any;
  options?: string[];
  data?: any;
}

function formatKey(key: string) {
  return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function renderDataView(data: any) {
  const rows: any[] | null = Array.isArray(data)
    ? data
    : Array.isArray(data?.predictions)
    ? data.predictions
    : null;

  if (rows) {
    if (rows.length === 0) return null;
    const cols = Object.keys(rows[0]);
    return (
      <div className="rounded border bg-card text-foreground overflow-x-auto max-h-60">
        <table className="w-full text-xs">
          <thead className="border-b bg-muted/60 text-left">
            <tr>
              {cols.map((c) => (
                <th key={c} className="px-2.5 py-1.5 font-semibold whitespace-nowrap">
                  {formatKey(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="border-b last:border-0">
                {cols.map((c) => (
                  <td key={c} className="px-2.5 py-1.5 whitespace-nowrap">
                    {row[c] === null || row[c] === undefined ? '-' : String(row[c])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (data && typeof data === 'object') {
    const entries = Object.entries(data).filter(([, v]) => typeof v !== 'object');
    if (entries.length === 0) return null;
    return (
      <div className="rounded border bg-card text-foreground p-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
        {entries.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-2 border-b border-border/50 pb-1">
            <span className="text-muted-foreground">{formatKey(k)}</span>
            <span className="font-medium">{String(v)}</span>
          </div>
        ))}
      </div>
    );
  }

  return null;
}

export default function AIAssistant() {
  const { business } = useAuth();
  const bizId = business?.id ?? 0;
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<'chat' | 'import'>('chat');

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ['products', bizId],
    queryFn: async () => (await api.get('/products')).data,
  });

  const { data: categories = [] } = useQuery<Category[]>({
    queryKey: ['categories', bizId],
    queryFn: async () => (await api.get('/products/categories')).data,
  });

  const [previewEdits, setPreviewEdits] = useState<Record<string, Record<string, any>>>({});

  const suggestions = [
    "Show today's revenue",
    'Which products are running low?',
    ...(products[0] ? [`Check stock of ${products[0].name}`] : []),
    ...(products[1] ? [`Order 10 ${products[1].name}`] : []),
    'Predict demand for the next 7 days',
  ];

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', text: 'Hello! I am your offline AssetX AI Assistant. Ask me to check stock, record sales, forecast demand, or upload an Excel/CSV file.' },
  ]);
  const [input, setInput] = useState('');

  // Import state
  const [importPreview, setImportPreview] = useState<any>(null);
  const [affectStock, setAffectStock] = useState(false);
  const [importResult, setImportResult] = useState<string>('');
  const [importError, setImportError] = useState<string>('');

  const { data: ollamaStatus } = useQuery({
    queryKey: ['assistant-status'],
    queryFn: async () => (await api.get('/assistant/status')).data,
    refetchInterval: 15000,
  });

  const chatMutation = useMutation({
    mutationFn: async (message: string) => (await api.post('/assistant/chat', { message })).data,
    onSuccess: (res) => {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.reply || 'Done.',
          actionId: res.action_id,
          preview: res.preview,
          options: res.options,
          data: res.data,
        },
      ]);
    },
    onError: (err: any) => {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: err.response?.data?.detail || 'Failed to process request.' },
      ]);
    },
  });

  const confirmMutation = useMutation({
    mutationFn: async (actionId: string) =>
      (
        await api.post('/assistant/confirm', {
          action_id: actionId,
          override_params: previewEdits[actionId] || undefined,
        })
      ).data,
    onSuccess: (res, actionId) => {
      setMessages((prev) =>
        prev.map((m) => (m.actionId === actionId ? { ...m, actionId: undefined } : m)).concat({
          role: 'assistant',
          text: res.reply,
          data: res.data,
        })
      );
      qc.invalidateQueries();
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (actionId: string) => (await api.post('/assistant/cancel', { action_id: actionId })).data,
    onSuccess: (_, actionId) => {
      setMessages((prev) =>
        prev.map((m) => (m.actionId === actionId ? { ...m, actionId: undefined } : m)).concat({
          role: 'assistant',
          text: 'Action cancelled.',
        })
      );
    },
  });

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || chatMutation.isPending) return;
    const msg = input.trim();
    setMessages((prev) => [...prev, { role: 'user', text: msg }]);
    setInput('');
    chatMutation.mutate(msg);
  };

  const handleFileUpload = async (file: File) => {
    setImportError('');
    setImportResult('');
    const form = new FormData();
    form.append('file', file);
    try {
      const res = await api.post('/imports/preview', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setImportPreview(res.data);
      setTab('import');
    } catch (err: any) {
      setImportError(err.response?.data?.detail || 'Failed to parse spreadsheet.');
      setTab('import');
    }
  };

  const executeImportMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post('/imports/execute', {
          import_type: importPreview.import_type,
          valid_rows: importPreview.valid_rows,
          affect_stock: affectStock,
          filename: importPreview.filename,
          file_hash: importPreview.file_hash,
        })
      ).data,
    onSuccess: (res) => {
      setImportResult(`Successfully imported ${res.imported_count} ${res.import_type} record(s).`);
      setImportPreview(null);
      qc.invalidateQueries();
    },
    onError: (err: any) => setImportError(err.response?.data?.detail || 'Import failed.'),
  });

  return (
    <div className="space-y-4 h-full flex flex-col">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Bot className="h-6 w-6 text-primary" />
            AI Assistant & Data Import
          </h1>
          <p className="text-sm text-muted-foreground">
            Offline Ollama ({ollamaStatus?.model || 'qwen2.5:1.5b'}) + deterministic Excel/CSV import
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span
            className={`text-xs px-2.5 py-1 rounded-full border ${
              ollamaStatus?.available
                ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                : 'bg-amber-500/10 text-amber-600 border-amber-500/30'
            }`}
          >
            {ollamaStatus?.available ? 'Ollama Online (Local)' : 'Ollama Offline (Import Still Works)'}
          </span>
          <div className="flex rounded-md border bg-card p-0.5 text-xs">
            <button
              onClick={() => setTab('chat')}
              className={`px-3 py-1.5 rounded ${tab === 'chat' ? 'bg-primary text-primary-foreground' : ''}`}
            >
              Assistant Chat
            </button>
            <button
              onClick={() => setTab('import')}
              className={`px-3 py-1.5 rounded ${tab === 'import' ? 'bg-primary text-primary-foreground' : ''}`}
            >
              Excel / CSV Import
            </button>
          </div>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.xlsx"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileUpload(f);
          e.target.value = '';
        }}
      />

      {tab === 'chat' ? (
        <div className="flex-1 flex flex-col rounded-lg border bg-card overflow-hidden min-h-[500px]">
          <div className="p-3 border-b bg-muted/30 flex flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button
                key={s}
                onClick={() => setInput(s)}
                className="text-xs px-2.5 py-1 rounded-full border bg-background hover:bg-accent"
              >
                {s}
              </button>
            ))}
          </div>

          <div className="flex-1 p-4 space-y-4 overflow-y-auto">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[80%] rounded-lg p-3 text-sm space-y-2 ${
                    m.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.text}</p>

                  {m.options && m.options.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {m.options.map((opt) => (
                        <button
                          key={opt}
                          onClick={() => {
                            setMessages((prev) => [...prev, { role: 'user', text: opt }]);
                            chatMutation.mutate(opt);
                          }}
                          className="text-xs px-2.5 py-1 rounded-md border bg-card text-foreground hover:bg-accent"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}

                  {m.preview && (
                    <div className="rounded border bg-card text-foreground p-3 space-y-2 text-xs">
                      <p className="font-semibold">Action Preview: {m.preview.summary}</p>
                      {m.actionId && m.preview.action === 'create_product' && m.preview.items?.[0] ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                          <div>
                            <label className="block text-[10px] text-muted-foreground">Name</label>
                            <input
                              className="w-full rounded border bg-background px-2 py-1 text-xs"
                              value={previewEdits[m.actionId]?.name ?? m.preview.items[0].name}
                              onChange={(e) =>
                                setPreviewEdits((prev) => ({
                                  ...prev,
                                  [m.actionId!]: { ...(prev[m.actionId!] || {}), name: e.target.value },
                                }))
                              }
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-muted-foreground">SKU</label>
                            <input
                              className="w-full rounded border bg-background px-2 py-1 text-xs"
                              value={previewEdits[m.actionId]?.sku ?? m.preview.items[0].sku}
                              onChange={(e) =>
                                setPreviewEdits((prev) => ({
                                  ...prev,
                                  [m.actionId!]: { ...(prev[m.actionId!] || {}), sku: e.target.value },
                                }))
                              }
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-muted-foreground">Category</label>
                            <select
                              className="w-full rounded border bg-background px-2 py-1 text-xs"
                              value={previewEdits[m.actionId]?.category_id ?? ''}
                              onChange={(e) =>
                                setPreviewEdits((prev) => ({
                                  ...prev,
                                  [m.actionId!]: {
                                    ...(prev[m.actionId!] || {}),
                                    category_id: e.target.value ? Number(e.target.value) : null,
                                  },
                                }))
                              }
                            >
                              <option value="">Unassigned</option>
                              {categories.map((c) => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] text-muted-foreground">Purchase Price</label>
                            <input
                              type="number"
                              step="0.01"
                              className="w-full rounded border bg-background px-2 py-1 text-xs"
                              value={previewEdits[m.actionId]?.purchase_price ?? m.preview.items[0].purchase_price}
                              onChange={(e) =>
                                setPreviewEdits((prev) => ({
                                  ...prev,
                                  [m.actionId!]: { ...(prev[m.actionId!] || {}), purchase_price: Number(e.target.value) },
                                }))
                              }
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-muted-foreground">Selling Price</label>
                            <input
                              type="number"
                              step="0.01"
                              className="w-full rounded border bg-background px-2 py-1 text-xs"
                              value={previewEdits[m.actionId]?.selling_price ?? m.preview.items[0].selling_price}
                              onChange={(e) =>
                                setPreviewEdits((prev) => ({
                                  ...prev,
                                  [m.actionId!]: { ...(prev[m.actionId!] || {}), selling_price: Number(e.target.value) },
                                }))
                              }
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-muted-foreground">Initial Stock</label>
                            <input
                              type="number"
                              className="w-full rounded border bg-background px-2 py-1 text-xs"
                              value={previewEdits[m.actionId]?.current_stock ?? m.preview.items[0].current_stock}
                              onChange={(e) =>
                                setPreviewEdits((prev) => ({
                                  ...prev,
                                  [m.actionId!]: { ...(prev[m.actionId!] || {}), current_stock: Number(e.target.value) },
                                }))
                              }
                            />
                          </div>
                        </div>
                      ) : (
                        m.preview.items?.length > 0 && renderDataView(m.preview.items)
                      )}
                      {m.actionId && (
                        <div className="flex gap-2 pt-1">
                          <button
                            onClick={() => confirmMutation.mutate(m.actionId!)}
                            disabled={confirmMutation.isPending}
                            className="inline-flex items-center gap-1 rounded bg-emerald-600 text-white px-3 py-1.5 font-medium"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Confirm
                          </button>
                          <button
                            onClick={() => cancelMutation.mutate(m.actionId!)}
                            className="inline-flex items-center gap-1 rounded border px-3 py-1.5 font-medium"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {m.data && !m.preview && renderDataView(m.data)}
                </div>
              </div>
            ))}
            {chatMutation.isPending && (
              <div className="text-xs text-muted-foreground">Thinking locally with {ollamaStatus?.model || 'qwen2.5:1.5b'}...</div>
            )}
          </div>

          <form onSubmit={handleSend} className="p-3 border-t flex gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach .csv or .xlsx"
              className="p-2 rounded-md border hover:bg-accent"
            >
              <Upload className="h-4 w-4" />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask AssetX AI (e.g. 'Add 50 units of Rice to stock')..."
              className="flex-1 rounded-md border bg-background px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={chatMutation.isPending || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium disabled:opacity-50"
            >
              <Send className="h-4 w-4" /> Send
            </button>
          </form>
        </div>
      ) : (
        <div className="rounded-lg border bg-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-primary" />
                Deterministic Excel / CSV Import
              </h2>
              <p className="text-xs text-muted-foreground">
                Supports .xlsx and .csv for products, historical_sales, historical_purchases, inventory_adjustments, and suppliers.
              </p>
            </div>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium"
            >
              <Upload className="h-4 w-4" /> Upload File
            </button>
          </div>

          {importError && <div className="rounded bg-destructive/10 text-destructive p-3 text-sm">{importError}</div>}
          {importResult && <div className="rounded bg-emerald-500/10 text-emerald-600 p-3 text-sm">{importResult}</div>}

          {importPreview && (
            <div className="space-y-4 border-t pt-4">
              {importPreview.duplicate_file && (
                <div className="rounded border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                  <strong>Duplicate File Detected:</strong> This exact file was already imported as{' '}
                  <code>{importPreview.previous_import?.filename}</code> on{' '}
                  {new Date(importPreview.previous_import?.imported_at).toLocaleString()}. Repeated import is blocked.
                </div>
              )}

              {importPreview.potential_duplicate_count > 0 && !importPreview.duplicate_file && (
                <div className="rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-600">
                  <strong>Potential Duplicate Rows:</strong> {importPreview.potential_duplicate_count} row(s) match existing sales by date, product, quantity, and price.
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm">
                <div className="rounded border p-3">
                  <p className="text-xs text-muted-foreground">Detected Type</p>
                  <p className="font-semibold">{importPreview.import_type}</p>
                </div>
                <div className="rounded border p-3">
                  <p className="text-xs text-muted-foreground">Valid / Invalid</p>
                  <p className="font-semibold">
                    <span className="text-emerald-600">{importPreview.valid_count}</span> /{' '}
                    <span className="text-destructive">{importPreview.invalid_count}</span>
                  </p>
                </div>
                <div className="rounded border p-3">
                  <p className="text-xs text-muted-foreground">Potential Duplicates</p>
                  <p className="font-semibold text-amber-600">{importPreview.potential_duplicate_count ?? 0}</p>
                </div>
                <div className="rounded border p-3">
                  <p className="text-xs text-muted-foreground">Total Units</p>
                  <p className="font-semibold">{importPreview.total_units ?? '-'}</p>
                </div>
                <div className="rounded border p-3">
                  <p className="text-xs text-muted-foreground">Total Revenue</p>
                  <p className="font-semibold">{importPreview.total_revenue ?? '-'}</p>
                </div>
              </div>

              {importPreview.column_mapping && (
                <div className="text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">Column Mapping: </span>
                  {Object.entries(importPreview.column_mapping).map(([k, v]) => `${k} ← "${v}"`).join(' · ')}
                </div>
              )}

              {importPreview.valid_rows?.length > 0 && renderDataView(importPreview.valid_rows.slice(0, 20))}

              {(importPreview.import_type === 'historical_sales' || importPreview.import_type === 'historical_purchases') && (
                <label className="flex items-center gap-2 text-sm p-3 rounded border bg-muted/40">
                  <input
                    type="checkbox"
                    checked={affectStock}
                    onChange={(e) => setAffectStock(e.target.checked)}
                  />
                  <span>
                    {importPreview.import_type === 'historical_sales'
                      ? 'Deduct stock for imported sales (leave unchecked if historical sales are already reflected in current stock)'
                      : 'Add stock for imported purchases (leave unchecked for historical expense records already reflected in current stock)'}
                  </span>
                </label>
              )}

              {importPreview.invalid_rows?.length > 0 && (
                <div className="rounded border border-amber-500/30 bg-amber-500/5 p-3 space-y-1 text-xs">
                  <p className="font-semibold flex items-center gap-1 text-amber-600">
                    <AlertTriangle className="h-4 w-4" /> Invalid Rows (will be skipped)
                  </p>
                  {importPreview.invalid_rows.slice(0, 5).map((r: any) => (
                    <p key={r.row_number}>Row {r.row_number}: {r.errors.join(', ')}</p>
                  ))}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  disabled={importPreview.valid_count === 0 || importPreview.duplicate_file || executeImportMutation.isPending}
                  onClick={() => executeImportMutation.mutate()}
                  className="rounded-md bg-emerald-600 text-white px-4 py-2 text-sm font-medium disabled:opacity-50"
                >
                  {executeImportMutation.isPending ? 'Importing...' : `Confirm Import (${importPreview.valid_count} rows)`}
                </button>
                <button
                  onClick={() => setImportPreview(null)}
                  className="rounded-md border px-4 py-2 text-sm"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
