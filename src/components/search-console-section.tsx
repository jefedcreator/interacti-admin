import type { ProductConfig } from '@/config/products';
import type { useSearchConsoleQuery } from '@/hooks/queries/use-search-console';
import { Button } from '@/primitives/Button';
import type { AnalyticsDays } from '@/types/admin';
import { AnalyticsChart } from './analytics-chart';
import { Problem, ReportSkeletons } from './report-states';
import { StatTile } from './stat-tile';
import { TopList } from './top-list';

export function SearchConsoleBody({
  product,
  days,
  query,
}: {
  product: ProductConfig;
  days: AnalyticsDays;
  query: ReturnType<typeof useSearchConsoleQuery>;
}) {
  const { data, error } = query;

  if (data?.configured) {
    return (
      <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
        <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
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
        {data.series.length ? (
          <div className="grid shrink-0 gap-3">
            <h2 className="text-body font-medium">Clicks</h2>
            <AnalyticsChart series={data.series} days={days} compact />
          </div>
        ) : null}
        <div className="grid min-h-0 min-w-0 flex-1 gap-3 lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
          <TopList
            title="Top searches"
            firstColumn="Search"
            rows={data.top.queries}
            empty="No searches in this period."
          />
          <TopList
            title="Top pages"
            firstColumn="Page"
            rows={data.top.pages}
            empty="No pages in this period."
          />
        </div>
        {data.note ? <p className="shrink-0 text-micro text-ink/50">{data.note}</p> : null}
      </div>
    );
  }
  if (data) {
    return <Problem title={data.note ?? `Search Console isn't set up for ${product.name}.`} />;
  }
  if (!error) return <ReportSkeletons />;
  if (error.kind === 'not-found' || error.kind === 'off') {
    return <Problem title={`Search Console isn't available from ${product.name} yet.`} />;
  }
  if (error.kind === 'unauthorized') {
    return <Problem title={`${product.name} didn't accept this token.`} />;
  }
  return (
    <Problem
      title="Couldn't load Search Console."
      detail={error.message}
      action={
        <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
          Try again
        </Button>
      }
    />
  );
}
