import type { ProductConfig } from '@/config/products';
import type { useAnalyticsQuery } from '@/hooks/queries/use-analytics';
import { Button } from '@/primitives/Button';
import type { AnalyticsDays } from '@/types/admin';
import { AnalyticsChart } from './analytics-chart';
import { Problem, ReportSkeletons } from './report-states';
import { StatTile } from './stat-tile';

export function AnalyticsBody({
  product,
  days,
  query,
}: {
  product: ProductConfig;
  days: AnalyticsDays;
  query: ReturnType<typeof useAnalyticsQuery>;
}) {
  const { data, error } = query;

  if (data?.configured) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {data.metrics.map((metric) => (
            <StatTile
              key={metric.key}
              label={metric.label}
              count={metric.count}
              previous={metric.previous}
              days={days}
              unit={metric.unit}
              better={metric.better}
            />
          ))}
        </div>
        {data.series.length > 0 ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <h2 className="text-body font-medium">
              {data.series
                .slice(0, 2)
                .map((line) => line.label)
                .join(' & ')}
            </h2>
            <div className="min-h-[160px] flex-1" style={{ maxHeight: '260px' }}>
              <AnalyticsChart series={data.series} days={days} />
            </div>
          </div>
        ) : null}
        {data.note ? <p className="text-micro text-ink/50">{data.note}</p> : null}
      </div>
    );
  }
  if (data) {
    return <Problem title={data.note ?? `Analytics isn't set up for ${product.name}.`} />;
  }
  if (!error) return <ReportSkeletons />;
  if (error.kind === 'not-found' || error.kind === 'off') {
    return <Problem title={`Analytics isn't available from ${product.name} yet.`} />;
  }
  if (error.kind === 'unauthorized') {
    return <Problem title={`${product.name} didn't accept this token.`} />;
  }
  return (
    <Problem
      title="Couldn't load analytics."
      detail={error.message}
      action={
        <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
          Try again
        </Button>
      }
    />
  );
}
