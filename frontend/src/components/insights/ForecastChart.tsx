import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { ChartContainer } from './ChartContainer';
import { EmptyChartState } from './EmptyChartState';

export interface CombinedDemandPoint {
  date: string;
  actual?: number | null;
  forecast?: number | null;
}

interface ForecastChartProps {
  data: CombinedDemandPoint[];
  todayDate: string;
  productLabel: string;
  horizonDays: number;
}

export function ForecastChart({
  data,
  todayDate,
  productLabel,
  horizonDays,
}: ForecastChartProps) {
  return (
    <ChartContainer
      title={`Historical vs Future Demand — ${productLabel} (${horizonDays}-Day Horizon)`}
      subtitle="Solid line: recorded completed sales | Dashed line: Edge AI recursive forecast"
      height={320}
    >
      {data.length === 0 ? (
        <EmptyChartState
          title="No historical or forecast series available"
          message="Record sales or train the Edge AI model to visualize historical demand and future projections."
        />
      ) : (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip />
            <Legend />
            {todayDate && (
              <ReferenceLine
                x={todayDate}
                stroke="var(--chart-expense)"
                strokeDasharray="3 3"
                label={{ value: 'Today', position: 'top', fontSize: 11, fill: 'var(--chart-expense)' }}
              />
            )}
            <Line
              type="monotone"
              dataKey="actual"
              name="Historical Actual Units"
              stroke="var(--chart-revenue)"
              strokeWidth={2}
              dot={false}
              connectNulls={false}
            />
            <Line
              type="monotone"
              dataKey="forecast"
              name="Predicted Future Units (Projection)"
              stroke="var(--chart-forecast)"
              strokeWidth={2}
              strokeDasharray="5 5"
              dot={{ r: 2 }}
              connectNulls={false}
            />
          </LineChart>
        </ResponsiveContainer>
      )}
    </ChartContainer>
  );
}
