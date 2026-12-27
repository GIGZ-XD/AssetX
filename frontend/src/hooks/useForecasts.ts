import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import type {
  DataSufficiencyResponse,
  ForecastResponse,
  HistoricalDemandPoint,
  RestockRecommendation,
} from '@/types/insights';
import type { Category, Product } from '@/types';

export function useForecasts(bizId: number, horizonDays: number, enabled = true) {
  const forecastQuery = useQuery<ForecastResponse>({
    queryKey: ['ai-forecast', bizId, horizonDays],
    queryFn: async () => (await api.get(`/ai/forecast?horizon_days=${horizonDays}`)).data,
    enabled: bizId > 0 && enabled,
  });

  const historicalQuery = useQuery<{ business_id: number; series: HistoricalDemandPoint[] }>({
    queryKey: ['ai-historical-demand', bizId],
    queryFn: async () => (await api.get('/ai/historical-demand?days=60')).data,
    enabled: bizId > 0 && enabled,
  });

  const sufficiencyQuery = useQuery<DataSufficiencyResponse>({
    queryKey: ['ai-sufficiency', bizId],
    queryFn: async () => (await api.get('/ai/sufficiency')).data,
    enabled: bizId > 0 && enabled,
  });

  const recommendationsQuery = useQuery<RestockRecommendation[]>({
    queryKey: ['ai-recommendations', bizId],
    queryFn: async () => (await api.get('/ai/recommendations')).data,
    enabled: bizId > 0 && enabled,
  });

  const productsQuery = useQuery<Product[]>({
    queryKey: ['products', bizId],
    queryFn: async () => (await api.get('/products')).data,
    enabled: bizId > 0 && enabled,
  });

  const categoriesQuery = useQuery<Category[]>({
    queryKey: ['categories', bizId],
    queryFn: async () => (await api.get('/products/categories')).data,
    enabled: bizId > 0 && enabled,
  });

  return {
    forecastQuery,
    historicalQuery,
    sufficiencyQuery,
    recommendationsQuery,
    productsQuery,
    categoriesQuery,
  };
}
