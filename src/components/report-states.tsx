import type { ReactNode } from 'react';
import { Skeleton } from '@/primitives/Skeleton';
import type { AdminApiError } from '@/utils/axios';

export function ReportSkeletons() {
  return (
    <div aria-hidden="true" className="grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="col-span-2 h-36" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
      </div>
      <Skeleton className="h-52" />
    </div>
  );
}

export function Problem({ title, detail, action }: { title: string; detail?: string; action?: ReactNode }) {
  return (
    <div className="grid justify-items-start gap-1">
      <p className="text-body">{title}</p>
      {detail ? <p className="text-micro text-ink/50">{detail}</p> : null}
      {action ? <div className="pt-2">{action}</div> : null}
    </div>
  );
}

export function periodShown(query: { data?: { configured: boolean }; error: AdminApiError | null }): boolean {
  const kind = query.error?.kind;
  return query.data?.configured !== false && kind !== 'not-found' && kind !== 'off' && kind !== 'unauthorized';
}
