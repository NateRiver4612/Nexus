import type {
  ArtifactContentType,
  ArtifactDownloadUrlType,
  ArtifactListType,
  ArtifactRefinementType,
  ArtifactWriteResultType,
  UpdateArtifactInputType,
} from '@nexus/types';

import { apiClient, fetchArrayBuffer, handleResponse } from '@/lib/client';

export async function getArtifacts(
  projectId?: string,
  conversationId?: string,
): Promise<ArtifactListType> {
  return (await handleResponse(
    await apiClient.api.v1.artifacts.$get({
      query: {
        ...(projectId ? { projectId } : {}),
        ...(conversationId ? { conversationId } : {}),
      },
    }),
  )) as ArtifactListType;
}

/** One version's text plus the full version list; omitting `version` reads the newest. */
export async function getArtifactContent({
  id,
  version,
}: {
  id: string;
  version?: number;
}): Promise<ArtifactContentType> {
  return (await handleResponse(
    await apiClient.api.v1.artifacts[':artifactId'].content.$get({
      param: { artifactId: id },
      query: version !== undefined ? { version } : {},
    }),
  )) as ArtifactContentType;
}

/** Raw bytes for an in-app preview, mirroring the attachment file endpoint. */
export async function getArtifactFile({
  id,
  version,
}: {
  id: string;
  version?: number;
}): Promise<ArrayBuffer> {
  const query = version !== undefined ? `?version=${version}` : '';
  return fetchArrayBuffer(`/api/v1/artifacts/${encodeURIComponent(id)}/file${query}`);
}

/** PDF rendering of a Word artifact version (converted server-side with LibreOffice). */
export async function getArtifactPreview({
  id,
  version,
}: {
  id: string;
  version?: number;
}): Promise<ArrayBuffer> {
  const query = version !== undefined ? `?version=${version}` : '';
  return fetchArrayBuffer(`/api/v1/artifacts/${encodeURIComponent(id)}/preview${query}`);
}

export async function getArtifactDownloadUrl({
  id,
  version,
}: {
  id: string;
  version?: number;
}): Promise<ArtifactDownloadUrlType> {
  return (await handleResponse(
    await apiClient.api.v1.artifacts[':artifactId']['download-url'].$get({
      param: { artifactId: id },
      query: version !== undefined ? { version } : {},
    }),
  )) as ArtifactDownloadUrlType;
}

export async function updateArtifact(id: string, input: UpdateArtifactInputType) {
  return handleResponse(
    await apiClient.api.v1.artifacts[':artifactId'].$patch({
      param: { artifactId: id },
      json: input,
    }),
  );
}

export async function deleteArtifact(id: string) {
  return handleResponse(
    await apiClient.api.v1.artifacts[':artifactId'].$delete({ param: { artifactId: id } }),
  );
}

/** Saves edited text as the next version; MIME and sources are preserved server-side. */
export async function saveArtifactVersion({
  id,
  content,
}: {
  id: string;
  content: string;
}): Promise<ArtifactWriteResultType> {
  return (await handleResponse(
    await apiClient.api.v1.artifacts[':artifactId'].versions.$post({
      param: { artifactId: id },
      json: { content },
    }),
  )) as ArtifactWriteResultType;
}

/** Generates a proposal and stores it as the artifact's pending refinement. */
export async function refineArtifact({
  id,
  instruction,
  version,
}: {
  id: string;
  instruction: string;
  version?: number;
}): Promise<ArtifactRefinementType> {
  return (await handleResponse(
    await apiClient.api.v1.artifacts[':artifactId'].refine.$post({
      param: { artifactId: id },
      json: version !== undefined ? { instruction, version } : { instruction },
    }),
  )) as ArtifactRefinementType;
}

/** The artifact's pending refinement, or null. */
export async function getArtifactRefinement(id: string): Promise<ArtifactRefinementType | null> {
  return (await handleResponse(
    await apiClient.api.v1.artifacts[':artifactId'].refinement.$get({
      param: { artifactId: id },
    }),
  )) as ArtifactRefinementType | null;
}

/** Saves the pending refinement as a new version and removes the proposal. */
export async function applyArtifactRefinement({
  id,
  content,
}: {
  id: string;
  /** Edited proposal text; omit to apply the stored AI text unchanged. */
  content?: string;
}): Promise<ArtifactWriteResultType> {
  return (await handleResponse(
    await apiClient.api.v1.artifacts[':artifactId'].refinement.apply.$post({
      param: { artifactId: id },
      json: content !== undefined ? { content } : {},
    }),
  )) as ArtifactWriteResultType;
}

export async function discardArtifactRefinement(id: string) {
  return handleResponse(
    await apiClient.api.v1.artifacts[':artifactId'].refinement.$delete({
      param: { artifactId: id },
    }),
  );
}
