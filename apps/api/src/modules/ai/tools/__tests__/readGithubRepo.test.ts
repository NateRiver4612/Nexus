import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { ToolContext } from '../../types';
import { formatTree, parseGithubUrl, readGithubRepoTool } from '../readGithubRepo';

const REPO_URL = 'https://github.com/owner/repo';

const makeCtx = (allowedUrls: string[]): ToolContext => ({
  db: {} as unknown as ToolContext['db'],
  projectId: 'project-1',
  conversationId: 'conversation-1',
  userId: 'user-1',
  taskId: null,
  milestoneId: null,
  allowedUrls: new Set(allowedUrls),
  artifactWrites: new Map(),
});

const jsonResponse = (data: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });

const baseMeta = {
  full_name: 'owner/repo',
  description: 'A demo repo',
  html_url: REPO_URL,
  default_branch: 'main',
  private: false,
  language: 'TypeScript',
  stargazers_count: 42,
  topics: ['demo'],
};

let originalFetch: typeof fetch;

beforeEach(() => {
  originalFetch = globalThis.fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const mockFetch = (route: (url: string) => Response | undefined) => {
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input);
    return route(url) ?? new Response('not found', { status: 404 });
  }) as unknown as typeof fetch;
};

describe('parseGithubUrl', () => {
  test('parses a plain repo link', () => {
    expect(parseGithubUrl({ url: REPO_URL })).toEqual({ owner: 'owner', repo: 'repo' });
  });

  test('strips .git and reads tree/blob paths', () => {
    expect(parseGithubUrl({ url: `${REPO_URL}.git` })).toEqual({ owner: 'owner', repo: 'repo' });
    expect(parseGithubUrl({ url: `${REPO_URL}/tree/main/src/app` })).toEqual({
      owner: 'owner',
      repo: 'repo',
      ref: 'main',
      path: 'src/app',
    });
    expect(parseGithubUrl({ url: `${REPO_URL}/blob/main/a/b.ts` })).toEqual({
      owner: 'owner',
      repo: 'repo',
      ref: 'main',
      path: 'a/b.ts',
    });
  });

  test('rejects non-github and malformed links', () => {
    expect(parseGithubUrl({ url: 'https://gitlab.com/owner/repo' })).toBeNull();
    expect(parseGithubUrl({ url: 'https://github.com/_owner/repo' })).toBeNull();
    expect(parseGithubUrl({ url: 'https://github.com/owner' })).toBeNull();
    expect(parseGithubUrl({ url: 'not a url' })).toBeNull();
  });
});

describe('formatTree', () => {
  test('filters noise and formats dirs vs files', () => {
    const out = formatTree({
      entries: [
        { path: 'src', type: 'tree' },
        { path: 'index.ts', type: 'blob', size: 10 },
        { path: 'node_modules/react/index.js', type: 'blob', size: 5 },
        { path: 'package-lock.json', type: 'blob', size: 999 },
      ],
      truncatedByGithub: false,
    });

    expect(out).toBe(['src/', 'index.ts (10b)'].join('\n'));
  });

  test('caps entries and notes the truncation', () => {
    const entries = Array.from({ length: 200 }, (_, index) => ({
      path: `file-${index}.ts`,
      type: 'blob',
      size: 1,
    }));

    const lines = formatTree({ entries, truncatedByGithub: false }).split('\n');

    expect(lines).toHaveLength(151);
    expect(lines.at(-1)).toContain('tree cut off');
  });
});

describe('readGithubRepoTool', () => {
  test('reads the repo overview (summary, README, tree, commits)', async () => {
    mockFetch((url) => {
      if (url.endsWith('/repos/owner/repo')) return jsonResponse(baseMeta);
      if (url.includes('/readme')) {
        return jsonResponse({
          content: Buffer.from('# Hello').toString('base64'),
          encoding: 'base64',
        });
      }
      if (url.includes('/git/trees/')) {
        return jsonResponse({
          tree: [
            { path: 'src', type: 'tree' },
            { path: 'index.ts', type: 'blob', size: 10 },
            { path: 'node_modules', type: 'tree' },
          ],
        });
      }
      if (url.includes('/commits')) {
        return jsonResponse([
          {
            sha: 'abcdef1234',
            commit: {
              message: 'Initial commit',
              author: { name: 'Ann', date: '2026-01-02T00:00:00Z' },
            },
          },
        ]);
      }
      return undefined;
    });

    const result = await readGithubRepoTool.run({
      ctx: makeCtx([REPO_URL]),
      args: { url: REPO_URL },
    });

    expect(result.failed).toBeFalsy();
    expect(result.content).toContain('owner/repo');
    expect(result.content).toContain('File tree');
    expect(result.content).toContain('index.ts');
    expect(result.content).not.toContain('node_modules');
    expect(result.content).toContain('# Hello');
    expect(result.content).toContain('Initial commit');
    expect(result.sources?.[0]).toMatchObject({ url: REPO_URL });
  });

  test('reads a single file', async () => {
    mockFetch((url) => {
      if (url.endsWith('/repos/owner/repo')) return jsonResponse(baseMeta);
      if (url.includes('/contents/')) {
        return jsonResponse({
          type: 'file',
          path: 'src/app.ts',
          size: 18,
          html_url: `${REPO_URL}/blob/main/src/app.ts`,
          content: Buffer.from('export const x = 1;').toString('base64'),
          encoding: 'base64',
        });
      }
      return undefined;
    });

    const result = await readGithubRepoTool.run({
      ctx: makeCtx([REPO_URL]),
      args: { url: REPO_URL, path: 'src/app.ts' },
    });

    expect(result.failed).toBeFalsy();
    expect(result.content).toContain('export const x = 1;');
    expect(result.sources?.[0]).toMatchObject({ url: `${REPO_URL}/blob/main/src/app.ts` });
  });

  test('lists a folder', async () => {
    mockFetch((url) => {
      if (url.endsWith('/repos/owner/repo')) return jsonResponse(baseMeta);
      if (url.includes('/contents/')) {
        return jsonResponse([
          { name: 'app.ts', path: 'src/app.ts', type: 'file', size: 12 },
          { name: 'lib', path: 'src/lib', type: 'dir' },
        ]);
      }
      return undefined;
    });

    const result = await readGithubRepoTool.run({
      ctx: makeCtx([REPO_URL]),
      args: { url: REPO_URL, path: 'src' },
    });

    expect(result.content).toContain('Folder src @ main');
    expect(result.content).toContain('src/app.ts (12b)');
    expect(result.content).toContain('src/lib/');
  });

  test('reports a missing repo', async () => {
    mockFetch(() => undefined);
    const result = await readGithubRepoTool.run({
      ctx: makeCtx([REPO_URL]),
      args: { url: REPO_URL },
    });
    expect(result.failed).toBe(true);
    expect(result.content).toContain('Not found');
  });

  test('reports a rate limit', async () => {
    globalThis.fetch = (async () =>
      new Response('', {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0' },
      })) as unknown as typeof fetch;

    const result = await readGithubRepoTool.run({
      ctx: makeCtx([REPO_URL]),
      args: { url: REPO_URL },
    });
    expect(result.failed).toBe(true);
    expect(result.content.toLowerCase()).toContain('rate limit');
  });

  test('refuses private repos', async () => {
    mockFetch((url) =>
      url.endsWith('/repos/owner/repo') ? jsonResponse({ ...baseMeta, private: true }) : undefined,
    );
    const result = await readGithubRepoTool.run({
      ctx: makeCtx([REPO_URL]),
      args: { url: REPO_URL },
    });
    expect(result.failed).toBe(true);
    expect(result.content).toContain('only public');
  });

  test('refuses a repo the user did not link', async () => {
    mockFetch(() => jsonResponse(baseMeta));
    const result = await readGithubRepoTool.run({
      ctx: makeCtx(['https://github.com/other/project']),
      args: { url: REPO_URL },
    });
    expect(result.failed).toBe(true);
    expect(result.content).toContain('Refused');
  });

  test('refuses non-github urls', async () => {
    const result = await readGithubRepoTool.run({
      ctx: makeCtx(['https://gitlab.com/owner/repo']),
      args: { url: 'https://gitlab.com/owner/repo' },
    });
    expect(result.failed).toBe(true);
    expect(result.content).toContain('not a github.com');
  });

  test('refuses path traversal', async () => {
    mockFetch((url) => (url.endsWith('/repos/owner/repo') ? jsonResponse(baseMeta) : undefined));
    const result = await readGithubRepoTool.run({
      ctx: makeCtx([REPO_URL]),
      args: { url: REPO_URL, path: '../../user' },
    });
    expect(result.failed).toBe(true);
    expect(result.content).toContain('invalid file path');
  });

  test('refuses binary files', async () => {
    mockFetch((url) => {
      if (url.endsWith('/repos/owner/repo')) return jsonResponse(baseMeta);
      if (url.includes('/contents/')) {
        return jsonResponse({
          type: 'file',
          path: 'logo.png',
          size: 8,
          html_url: `${REPO_URL}/blob/main/logo.png`,
          content: Buffer.from('a\u0000b').toString('base64'),
          encoding: 'base64',
        });
      }
      return undefined;
    });

    const result = await readGithubRepoTool.run({
      ctx: makeCtx([REPO_URL]),
      args: { url: REPO_URL, path: 'logo.png' },
    });
    expect(result.failed).toBe(true);
    expect(result.content).toContain('binary');
  });

  test('refuses oversized files', async () => {
    mockFetch((url) => {
      if (url.endsWith('/repos/owner/repo')) return jsonResponse(baseMeta);
      if (url.includes('/contents/')) {
        return jsonResponse({
          type: 'file',
          path: 'big.bin',
          size: 400_000,
          html_url: `${REPO_URL}/blob/main/big.bin`,
          content: Buffer.from('x').toString('base64'),
          encoding: 'base64',
        });
      }
      return undefined;
    });

    const result = await readGithubRepoTool.run({
      ctx: makeCtx([REPO_URL]),
      args: { url: REPO_URL, path: 'big.bin' },
    });
    expect(result.failed).toBe(true);
    expect(result.content).toContain('too large');
  });
});
