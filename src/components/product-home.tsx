import type { ProductConfig } from '@/config/products';
import { useAnalyticsQuery } from '@/hooks/queries/use-analytics';
import { useSearchConsoleQuery } from '@/hooks/queries/use-search-console';
import { useDays } from '@/hooks/use-days';
import { useView } from '@/hooks/use-view';
import { cn } from '@/utils/cn';
import { AnalyticsBody } from './analytics-section';
import { PeriodSwitch } from './period-switch';
import { periodShown } from './report-states';
import { SearchConsoleBody } from './search-console-section';
import { VIEW_PANEL_ID, ViewTabs, viewTabId } from './view-tabs';

export function ProductHome({ product }: { product: ProductConfig }) {
  const [view, setView] = useView();
  const [days, setDays] = useDays();
  const showingSearch = view === 'search-console';
  const analytics = useAnalyticsQuery(product.slug, days, !showingSearch);
  const search = useSearchConsoleQuery(product.slug, days, showingSearch);
  const active = showingSearch ? search : analytics;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <ViewTabs value={view} onChange={setView} />
        {periodShown(active) ? <PeriodSwitch value={days} onChange={setDays} /> : null}
      </div>
      <section
        key={view}
        role="tabpanel"
        id={VIEW_PANEL_ID}
        aria-labelledby={viewTabId(view)}
        aria-busy={active.isLoading}
        tabIndex={0}
        className={cn(
          'flex min-h-0 min-w-0 flex-1 flex-col',
          showingSearch && 'overflow-y-auto lg:overflow-visible',
        )}
      >
        {showingSearch ? (
          <SearchConsoleBody product={product} days={days} query={search} />
        ) : (
          <AnalyticsBody product={product} days={days} query={analytics} />
        )}
      </section>
    </div>
  );
}
