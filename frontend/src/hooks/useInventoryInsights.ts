import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import type { InventoryIntelligenceItem, RestockRecommendation } from '@/types/insights';
import type { Product, Supplier } from '@/types';

export function useInventoryInsights(bizId: number, enabled = true) {
  const inventoryQuery = useQuery<{ business_id: number; items: InventoryIntelligenceItem[] }>({
    queryKey: ['insights-inventory', bizId],
    queryFn: async () => (await api.get('/insights/inventory-intelligence')).data,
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

  const suppliersQuery = useQuery<Supplier[]>({
    queryKey: ['suppliers', bizId],
    queryFn: async () => (await api.get('/suppliers')).data,
    enabled: bizId > 0 && enabled,
  });

  return {
    inventoryQuery,
    recommendationsQuery,
    productsQuery,
    suppliersQuery,
  };
}
