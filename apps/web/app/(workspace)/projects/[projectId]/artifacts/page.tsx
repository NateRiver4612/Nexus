'use client';

import { useCallback } from 'react';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';

import { ArtifactsView } from '@/components/artifacts/ArtifactsView';

export default function Page() {
  const { projectId } = useParams<{ projectId: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestedArtifactId = searchParams.get('artifactId');

  const handleArtifactIdChange = useCallback(
    (artifactId: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (artifactId) params.set('artifactId', artifactId);
      else params.delete('artifactId');

      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname);
    },
    [pathname, router, searchParams],
  );

  return (
    <ArtifactsView
      projectId={projectId}
      requestedArtifactId={requestedArtifactId}
      onArtifactIdChange={handleArtifactIdChange}
    />
  );
}
