import { useId } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/primitives/table';
import type { SearchRow } from '@/types/admin';
import { formatMetricValue } from '@/utils/analytics';
import { formatCount } from '@/utils/format';

const numericCell = 'px-1.5 text-right sm:px-3';

export function TopList({
  title,
  firstColumn,
  rows,
  empty,
}: {
  title: string;
  firstColumn: string;
  rows: SearchRow[];
  empty: string;
}) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      tabIndex={rows.length ? 0 : undefined}
      className="max-h-64 min-h-0 min-w-0 overflow-y-auto rounded-[var(--radius-control)] border border-ink/10 lg:max-h-none"
    >
      <h2 id={headingId} className="px-3 pt-3 text-body font-medium">{title}</h2>
      {rows.length ? (
        <Table aria-labelledby={headingId} className="text-micro sm:text-body">
          <TableHeader>
            <TableRow>
              <TableHead className="w-full pl-3 pr-1.5">{firstColumn}</TableHead>
              <TableHead className={numericCell}>Clicks</TableHead>
              <TableHead className={numericCell}>Impressions</TableHead>
              <TableHead className={numericCell}>CTR</TableHead>
              <TableHead className={numericCell}>Position</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.key}>
                <TableCell className="max-w-0 truncate pl-3 pr-1.5" title={row.key}>{row.key}</TableCell>
                <TableCell className={numericCell}>{formatCount(row.clicks)}</TableCell>
                <TableCell className={numericCell}>{formatCount(row.impressions)}</TableCell>
                <TableCell className={numericCell}>{formatMetricValue(row.ctr, 'percent')}</TableCell>
                <TableCell className={numericCell}>{formatMetricValue(row.position, 'decimal')}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="p-3 text-micro text-ink/50">{empty}</p>
      )}
    </section>
  );
}
