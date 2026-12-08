'use client';

import { useParams } from 'next/navigation';

import { ArtifactsView } from '@/components/artifacts/ArtifactsView';

export default function Page() {
  const { projectId } = useParams<{ projectId: string }>();

  return <ArtifactsView projectId={projectId} />;
}
