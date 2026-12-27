import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BrainCircuit, RefreshCw } from 'lucide-react';
import { api } from '@/services/api';

export default function AIInsights() {
  const qc = useQueryClient();

  const { data: status } = useQuery({
    queryKey: ['ai-status'],
    queryFn: async () => (await api.get('/ai/status')).data,
  });

  const { data: forecast } = useQuery({
    queryKey: ['ai-forecast'],
    queryFn: async () => (await api.get('/ai/forecast?horizon_days=7')).data,
  });

  const { data: recommendations = [] } = useQuery<any[]>({
    queryKey: ['ai-recommendations'],
    queryFn: async () => (await api.get('/ai/recommendations')).data,
  });

  const trainMutation = useMutation({
    mutationFn: async () => (await api.post('/ai/train')).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ai-status'] });
      qc.invalidateQueries({ queryKey: ['ai-forecast'] });
      qc.invalidateQueries({ queryKey: ['ai-recommendations'] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <BrainCircuit className="h-6 w-6 text-primary" />
            Edge AI Insights
          </h1>
          <p className="text-sm text-muted-foreground">
            100% local Scikit-learn demand forecasting & restocking intelligence
          </p>
        </div>
        <button
          onClick={() => trainMutation.mutate()}
          disabled={trainMutation.isPending}
          className="inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${trainMutation.isPending ? 'animate-spin' : ''}`} />
          {trainMutation.isPending ? 'Training Local Models...' : 'Train / Retrain Models'}
        </button>
      </div>

      {trainMutation.data && (
        <div className="rounded-lg border bg-card p-4 text-sm">
          <p className="font-medium">{trainMutation.data.message}</p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border bg-card p-4">
          <p className="text-xs text-muted-foreground">Active Algorithm</p>
          <p className="text-lg font-semibold mt-1">{status?.model_ready ? status.algorithm : 'Not Trained'}</p>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <p className="text-xs text-muted-foreground">Validation MAE / RMSE</p>
          <p className="text-lg font-semibold mt-1">
            {status?.model_ready ? `${status.mae} / ${status.rmse}` : '-'}
          </p>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <p className="text-xs text-muted-foreground">Training Rows</p>
          <p className="text-lg font-semibold mt-1">{status?.training_rows ?? 0}</p>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <p className="text-xs text-muted-foreground">Last Trained</p>
          <p className="text-sm font-medium mt-1">
            {status?.trained_at ? new Date(status.trained_at).toLocaleString() : 'Never'}
          </p>
        </div>
      </div>

      <div className="rounded-lg border bg-card p-4 space-y-3">
        <h2 className="font-semibold">Restocking Recommendations</h2>
        {recommendations.length === 0 ? (
          <p className="text-sm text-muted-foreground">No products available for recommendations.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50 text-left">
                <tr>
                  <th className="p-2.5 font-medium">Product</th>
                  <th className="p-2.5 font-medium">Stock</th>
                  <th className="p-2.5 font-medium">7-Day Demand</th>
                  <th className="p-2.5 font-medium">Recommendation</th>
                  <th className="p-2.5 font-medium">Suggested Qty</th>
                  <th className="p-2.5 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody>
                {recommendations.map((r) => (
                  <tr key={r.product_id} className="border-b last:border-0">
                    <td className="p-2.5 font-medium">{r.product_name}</td>
                    <td className="p-2.5">{r.current_stock}</td>
                    <td className="p-2.5">{r.predicted_7d_demand}</td>
                    <td className="p-2.5">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                          r.recommendation === 'Restock immediately'
                            ? 'bg-destructive/15 text-destructive'
                            : r.recommendation === 'Restock soon'
                            ? 'bg-amber-500/15 text-amber-600'
                            : 'bg-emerald-500/15 text-emerald-600'
                        }`}
                      >
                        {r.recommendation}
                      </span>
                    </td>
                    <td className="p-2.5 font-semibold">{r.suggested_order_qty}</td>
                    <td className="p-2.5 text-muted-foreground text-xs">{r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {forecast?.model_available && (
        <div className="rounded-lg border bg-card p-4 space-y-3">
          <h2 className="font-semibold">Demand Forecast</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50 text-left">
                <tr>
                  <th className="p-2.5 font-medium">Product</th>
                  <th className="p-2.5 font-medium">Next Day</th>
                  <th className="p-2.5 font-medium">Next 7 Days</th>
                  <th className="p-2.5 font-medium">Next 30 Days</th>
                </tr>
              </thead>
              <tbody>
                {forecast.predictions.map((p: any) => (
                  <tr key={p.product_id} className="border-b last:border-0">
                    <td className="p-2.5 font-medium">{p.product_name}</td>
                    <td className="p-2.5">{p.predicted_next_day}</td>
                    <td className="p-2.5">{p.predicted_next_7_days}</td>
                    <td className="p-2.5">{p.predicted_next_30_days}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
