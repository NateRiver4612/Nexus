import type { SearchQueryType, SearchResultsType } from '@nexus/types';

import { apiClient, handleResponse } from '@/lib/client';

export async function search(query: SearchQueryType): Promise<SearchResultsType> {
  return (await handleResponse(await apiClient.api.v1.search.$get({ query }))) as SearchResultsType;
}
