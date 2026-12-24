'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { getAttachmentFile, getAttachmentPreview } from '@/api/attachments';
import { getArtifactFile, getArtifactPreview } from '@/api/artifacts';
import { getKnowledgeSourceFile, getKnowledgeSourcePreview } from '@/api/knowledge';
import { isDocxMime, isTextPreviewMime } from '@/lib/utils';

import { filePreviewKeys } from './queryKeys';

export type FilePreviewSource =
  | { kind: 'attachment'; conversationId: string; attachmentId: string }
  | { kind: 'artifact'; artifactId: string; version?: number }
  | { kind: 'knowledge'; projectId: string; sourceId: string };

export type FilePreviewState = {
  /** Blob URL for binary renderers; revoked when the source changes or the hook unmounts. */
  objectUrl: string | null;
  /** Decoded text for text-like files. */
  text: string | null;
  /** Raw bytes for renderers that parse the file themselves (DOCX, XLSX, PDF). */
  buffer: ArrayBuffer | null;
  /** MIME type to render with: `application/pdf` when a Word doc was converted. */
  mimeType: string;
  isLoading: boolean;
  error: string | null;
};

type FilePreviewPayload = {
  text: string | null;
  buffer: ArrayBuffer | null;
  mimeType: string;
};

const IDLE: FilePreviewState = {
  objectUrl: null,
  text: null,
  buffer: null,
  mimeType: '',
  isLoading: false,
  error: null,
};

function keyFor(source: FilePreviewSource, mimeType: string) {
  switch (source.kind) {
    case 'attachment':
      return filePreviewKeys.attachment(source.conversationId, source.attachmentId, mimeType);
    case 'artifact':
      return filePreviewKeys.artifact(source.artifactId, source.version, mimeType);
    case 'knowledge':
      return filePreviewKeys.knowledge(source.projectId, source.sourceId, mimeType);
  }
}

// Loads a file's bytes and returns whichever shape its renderer needs. Text-like files decode in
// the browser; everything else keeps its bytes. Bytes go through the authenticated API, so
// previews don't depend on S3 CORS or presigned-URL expiry. DOCX is fetched as a server-converted
// PDF; if that fails, raw bytes fall back to the DOCX renderer. Spreadsheets (even CSV) keep raw
// bytes for the grid renderer.
//
// Example — knowledge markdown in, decoded text out:
//   input:  { source: { kind: 'knowledge', projectId: 'p1', sourceId: 's1' }, mimeType: 'text/markdown' }
//   output: { text: '# Title…', buffer: null, mimeType: 'text/markdown' }
async function loadFilePreview({
  source,
  mimeType,
}: {
  source: FilePreviewSource;
  mimeType: string;
}): Promise<FilePreviewPayload> {
  const loadRaw = async (): Promise<ArrayBuffer> => {
    switch (source.kind) {
      case 'attachment':
        return getAttachmentFile(source.conversationId, source.attachmentId);
      case 'artifact':
        return getArtifactFile({ id: source.artifactId, version: source.version });
      case 'knowledge':
        return getKnowledgeSourceFile(source.projectId, source.sourceId);
    }
  };

  const loadConvertedPdf = async (): Promise<ArrayBuffer> => {
    switch (source.kind) {
      case 'attachment':
        return getAttachmentPreview(source.conversationId, source.attachmentId);
      case 'artifact':
        return getArtifactPreview({ id: source.artifactId, version: source.version });
      case 'knowledge':
        return getKnowledgeSourcePreview(source.projectId, source.sourceId);
    }
  };

  let buffer: ArrayBuffer;
  let renderMimeType = mimeType;

  // Word renders faithfully as a server-converted PDF; if convert is down, raw bytes use DocxPreview.
  if (isDocxMime(mimeType)) {
    try {
      buffer = await loadConvertedPdf();
      renderMimeType = 'application/pdf';
    } catch {
      // Gotenberg may be down; fall back to the raw bytes and the DOCX renderer.
      buffer = await loadRaw();
    }
  } else {
    buffer = await loadRaw();
  }

  if (isTextPreviewMime(renderMimeType)) {
    return {
      text: new TextDecoder().decode(buffer),
      buffer: null,
      mimeType: renderMimeType,
    };
  }

  return { text: null, buffer, mimeType: renderMimeType };
}

export function useFilePreview({
  source,
  mimeType,
  enabled = true,
}: {
  source: FilePreviewSource | null;
  mimeType: string;
  enabled?: boolean;
}): FilePreviewState {
  const active = enabled && source !== null;
  // File bytes are immutable per source/version/mime, so a cached payload never needs a
  // background refetch — reopening a preview should reuse it instead of hitting the API.
  const query = useQuery({
    queryKey: source ? keyFor(source, mimeType) : filePreviewKeys.all,
    queryFn: () => {
      if (!source) throw new Error('No file source.');
      return loadFilePreview({ source, mimeType });
    },
    enabled: active,
    staleTime: Infinity,
    retry: false,
  });

  const payload = active ? query.data : undefined;
  // The blob URL is created in an effect, so keep it paired with the payload it
  // came from. A cached file can be ready before that effect runs.
  const [blob, setBlob] = useState<{ payload: FilePreviewPayload; url: string } | null>(null);

  // Make a fresh URL per payload and revoke it on cleanup, so switching files
  // never reuses a URL pointing at the old bytes.
  useEffect(() => {
    if (!payload?.buffer) {
      setBlob(null);
      return;
    }

    const url = URL.createObjectURL(new Blob([payload.buffer], { type: payload.mimeType }));
    setBlob({ payload, url });
    return () => URL.revokeObjectURL(url);
  }, [payload]);

  if (!active) return IDLE;

  if (query.isError) {
    return {
      objectUrl: null,
      text: null,
      buffer: null,
      mimeType,
      isLoading: false,
      error: query.error instanceof Error ? query.error.message : 'Could not load this file.',
    };
  }

  if (!payload) {
    return {
      objectUrl: null,
      text: null,
      buffer: null,
      mimeType,
      isLoading: true,
      error: null,
    };
  }

  if (payload.text !== null) {
    return {
      objectUrl: null,
      text: payload.text,
      buffer: null,
      mimeType: payload.mimeType,
      isLoading: false,
      error: null,
    };
  }

  // Reopening a cached PDF returns its bytes on the first render, before a new
  // blob URL exists (the old one was revoked on close). Report loading for that
  // frame so the UI never shows a dead URL or flashes "No preview available".
  const objectUrl = blob?.payload === payload ? blob.url : null;
  if (objectUrl === null) {
    return {
      objectUrl: null,
      text: null,
      buffer: null,
      mimeType: payload.mimeType,
      isLoading: true,
      error: null,
    };
  }

  return {
    objectUrl,
    text: null,
    buffer: payload.buffer,
    mimeType: payload.mimeType,
    isLoading: false,
    error: null,
  };
}
