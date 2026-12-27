import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import type {
  AIStatusResponse,
  BacktestResponse,
  DataSufficiencyResponse,
  ModelCandidateMetric,
  ModelHistoryItem,
} from '@/types/insights';

export function useModelPerformance(bizId: number, enabled = true) {
  const qc = useQueryClient();

  const statusQuery = useQuery<AIStatusResponse>({
    queryKey: ['ai-status', bizId],
    queryFn: async () => (await api.get('/ai/status')).data,
    enabled: bizId > 0 && enabled,
  });

  const sufficiencyQuery = useQuery<DataSufficiencyResponse>({
    queryKey: ['ai-sufficiency', bizId],
    queryFn: async () => (await api.get('/ai/sufficiency')).data,
    enabled: bizId > 0 && enabled,
  });

  const comparisonQuery = useQuery<{
    model_ready: boolean;
    business_id: number;
    active_algorithm?: string;
    version?: string;
    candidates: ModelCandidateMetric[];
  }>({
    queryKey: ['ai-comparison', bizId],
    queryFn: async () => (await api.get('/ai/comparison')).data,
    enabled: bizId > 0 && enabled,
  });

  const historyQuery = useQuery<{ business_id: number; versions: ModelHistoryItem[] }>({
    queryKey: ['ai-history', bizId],
    queryFn: async () => (await api.get('/ai/history')).data,
    enabled: bizId > 0 && enabled,
  });

  const backtestQuery = useQuery<BacktestResponse>({
    queryKey: ['ai-backtest', bizId],
    queryFn: async () => (await api.get('/ai/backtest')).data,
    enabled: bizId > 0 && enabled,
  });

  const invalidateAllML = () => {
    qc.invalidateQueries({ queryKey: ['ai-status', bizId] });
    qc.invalidateQueries({ queryKey: ['ai-sufficiency', bizId] });
    qc.invalidateQueries({ queryKey: ['ai-comparison', bizId] });
    qc.invalidateQueries({ queryKey: ['ai-history', bizId] });
    qc.invalidateQueries({ queryKey: ['ai-forecast', bizId] });
    qc.invalidateQueries({ queryKey: ['ai-recommendations', bizId] });
    qc.invalidateQueries({ queryKey: ['ai-backtest', bizId] });
  };

  const trainMutation = useMutation({
    mutationFn: async () => (await api.post('/ai/train')).data,
    onSuccess: invalidateAllML,
  });

  const rollbackMutation = useMutation({
    mutationFn: async (version: string) => (await api.post(`/ai/rollback/${version}`)).data,
    onSuccess: invalidateAllML,
  });

  return {
    statusQuery,
    sufficiencyQuery,
    comparisonQuery,
    historyQuery,
    backtestQuery,
    trainMutation,
    rollbackMutation,
  };
}
