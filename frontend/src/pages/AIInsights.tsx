import { useState } from 'react';
import {
  BrainCircuit,
  TrendingUp,
  Boxes,
  Sparkles,
  Cpu,
  Target,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import type { InsightsTab } from '@/types/insights';
import { BusinessPerformance } from '@/components/insights/BusinessPerformance';
import { InventoryIntelligence } from '@/components/insights/InventoryIntelligence';
import { PredictiveAnalytics } from '@/components/insights/PredictiveAnalytics';
import { ModelPerformance } from '@/components/insights/ModelPerformance';
import { ForecastAccuracy } from '@/components/insights/ForecastAccuracy';

const TABS: { id: InsightsTab; label: string; icon: typeof TrendingUp }[] = [
  { id: 'performance', label: 'Business Performance', icon: TrendingUp },
  { id: 'inventory', label: 'Inventory Intelligence', icon: Boxes },
  { id: 'predictive', label: 'Predictive Analytics', icon: Sparkles },
  { id: 'models', label: 'Model Performance', icon: Cpu },
  { id: 'accuracy', label: 'Forecast Accuracy', icon: Target },
];

export default function AIInsights() {
  const { business } = useAuth();
  const bizId = business?.id ?? 0;
  const currencySymbol = business?.currency_symbol || '₹';
  const [tab, setTab] = useState<InsightsTab>('performance');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <BrainCircuit className="h-6 w-6 text-primary" />
            AI &amp; Business Insights
          </h1>
          <p className="text-sm text-muted-foreground">
            {business?.name || 'Active Business'} — Financial analytics, inventory intelligence, and Edge AI Forecasting V3
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Business Insights sections"
          className="flex flex-wrap gap-1 rounded-lg border bg-card p-1"
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'performance' && (
        <BusinessPerformance bizId={bizId} currencySymbol={currencySymbol} />
      )}
      {tab === 'inventory' && (
        <InventoryIntelligence bizId={bizId} currencySymbol={currencySymbol} />
      )}
      {tab === 'predictive' && (
        <PredictiveAnalytics bizId={bizId} currencySymbol={currencySymbol} />
      )}
      {tab === 'models' && <ModelPerformance bizId={bizId} />}
      {tab === 'accuracy' && <ForecastAccuracy bizId={bizId} />}
    </div>
  );
}
