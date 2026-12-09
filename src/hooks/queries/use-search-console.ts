import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ProductSlug } from '@/config/products';
import { useProductApi } from '@/hooks/use-product-api';
import type { AdminSearchConsole, AnalyticsDays } from '@/types/admin';
import type { AdminApiError } from '@/utils/axios';
import { adminKeys } from './keys';
import { notConnected } from './use-manifest';

export function useSearchConsoleQuery(
  slug: ProductSlug,
  days: AnalyticsDays,
  enabled: boolean,
): UseQueryResult<AdminSearchConsole, AdminApiError> {
  const api = useProductApi(slug);

  return useQuery<AdminSearchConsole, AdminApiError>({
    queryKey: adminKeys.searchConsole(slug, days),
    queryFn: () => (api ? api.searchConsole(days) : Promise.reject(notConnected())),
    enabled: api !== null && enabled,
  });
}
