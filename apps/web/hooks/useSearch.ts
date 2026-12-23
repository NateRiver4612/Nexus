import { keepPreviousData, useQuery } from '@tanstack/react-query';

import type { SearchQueryType } from '@nexus/types';

import { search } from '@/api/search';

import { searchKeys } from './queryKeys';

export function useSearch(query: SearchQueryType, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: searchKeys.results(query),
    queryFn: () => search(query),
    // An empty query is the dialog's default state, so callers gate on visibility instead.
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
  });
}
