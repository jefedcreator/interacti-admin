import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { readView, type ProductView } from '@/utils/analytics';
import { createUrl, withParam } from '@/utils/search-params';

export function useView(): [ProductView, (view: ProductView) => void] {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const current = useMemo(() => new URLSearchParams(search), [search]);
  const view = readView(current);

  const setView = useCallback(
    (next: ProductView) => {
      const params = withParam(current, 'view', next === 'analytics' ? null : next, {
        resetPage: false,
      });
      void navigate(createUrl(pathname, params) + hash, { replace: true, preventScrollReset: true });
    },
    [current, hash, navigate, pathname],
  );

  return [view, setView];
}
