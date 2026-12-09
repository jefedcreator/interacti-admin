import { VIEW_LABELS, type ProductView } from '@/utils/analytics';
import { cn } from '@/utils/cn';

export const VIEW_PANEL_ID = 'view-panel';

export function viewTabId(view: ProductView): string {
  return `view-tab-${view}`;
}

const VIEWS = ['analytics', 'search-console'] as const;

interface ViewTabsProps {
  value: ProductView;
  onChange(view: ProductView): void;
}

export function ViewTabs({ value, onChange }: ViewTabsProps) {
  return (
    <div role="tablist" aria-label="View" className="inline-flex gap-1 rounded-full border border-ink/10 p-1">
      {VIEWS.map((view) => (
        <button
          key={view}
          type="button"
          role="tab"
          id={viewTabId(view)}
          aria-controls={VIEW_PANEL_ID}
          aria-selected={value === view}
          tabIndex={value === view ? 0 : -1}
          className={cn(
            'min-h-9 cursor-pointer whitespace-nowrap rounded-full px-4 text-micro transition-colors duration-300',
            value === view ? 'bg-ink font-medium text-ground' : 'text-ink/50 hover:text-ink',
            'focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-ink',
          )}
          onClick={() => onChange(view)}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            // With two tabs, either direction moves to the other tab, including at the ends.
            const next = view === 'analytics' ? 'search-console' : 'analytics';
            event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#${viewTabId(next)}`)?.focus();
            onChange(next);
          }}
        >
          {VIEW_LABELS[view]}
        </button>
      ))}
    </div>
  );
}
