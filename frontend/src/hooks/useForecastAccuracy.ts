import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import type { BacktestResponse, ReconcileResponse, SnapshotItem } from '@/types/insights';
import type { Product } from '@/types';

export function useForecastAccuracy(bizId: number, enabled = true) {
  const qc = useQueryClient();

  const snapshotsQuery = useQuery<{ business_id: number; snapshots: SnapshotItem[] }>({
    queryKey: ['ai-snapshots', bizId],
    queryFn: async () => (await api.get('/ai/snapshots?limit=200')).data,
    enabled: bizId > 0 && enabled,
  });

  const reconcileQuery = useQuery<ReconcileResponse>({
    queryKey: ['ai-reconcile', bizId],
    queryFn: async () => (await api.post('/ai/snapshots/reconcile')).data,
    enabled: bizId > 0 && enabled,
  });

  const backtestQuery = useQuery<BacktestResponse>({
    queryKey: ['ai-backtest', bizId],
    queryFn: async () => (await api.get('/ai/backtest')).data,
    enabled: bizId > 0 && enabled,
  });

  const productsQuery = useQuery<Product[]>({
    queryKey: ['products', bizId],
    queryFn: async () => (await api.get('/products')).data,
    enabled: bizId > 0 && enabled,
  });

  const recordSnapshotsMutation = useMutation({
    mutationFn: async (horizonDays: number = 7) =>
      (await api.post(`/ai/snapshots?horizon_days=${horizonDays}`)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ai-snapshots', bizId] });
      qc.invalidateQueries({ queryKey: ['ai-reconcile', bizId] });
    },
  });

  return {
    snapshotsQuery,
    reconcileQuery,
    backtestQuery,
    productsQuery,
    recordSnapshotsMutation,
  };
}
