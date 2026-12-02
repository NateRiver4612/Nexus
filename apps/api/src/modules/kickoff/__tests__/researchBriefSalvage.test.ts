import { describe, expect, test } from 'bun:test';

import { clampSection, salvageResearchBrief } from '../generate/researchBriefSalvage';

describe('clampSection', () => {
  test('leaves text within the budget untouched and trims whitespace', () => {
    expect(clampSection('  hello world  ', 100)).toBe('hello world');
  });

  test('cuts at the last sentence terminator when it keeps most of the budget', () => {
    const value = `${'a'.repeat(45)}. ${'b'.repeat(30)}`;

    expect(clampSection(value, 50)).toBe(`${'a'.repeat(45)}.`);
  });

  test('cuts at the last word boundary rather than mid-word', () => {
    const value = 'word '.repeat(30);

    expect(clampSection(value, 25)).toBe('word word word word word');
  });

  test('hard-cuts unpunctuated text with no whitespace', () => {
    expect(clampSection('a'.repeat(100), 40)).toBe('a'.repeat(40));
  });
});

describe('salvageResearchBrief', () => {
  test('clamps an over-length objective and returns a valid brief', () => {
    const salvaged = salvageResearchBrief({
      objective: 'x'.repeat(500),
      known: '',
      scope: 'In scope: the order lifecycle. Out of scope: unrelated topics.',
    });

    expect(salvaged).not.toBeNull();
    expect(salvaged?.objective).toHaveLength(400);
  });

  test('returns a brief that is already within limits unchanged', () => {
    const brief = {
      objective: 'Research production-grade resilience patterns for an order lifecycle service.',
      known: 'The user knows TypeScript and Postgres.',
      scope: 'Focus on messaging, retries, and idempotency. Exclude frontend work.',
    };

    expect(salvageResearchBrief(brief)).toEqual(brief);
  });

  test('falls back to the default when known is absent', () => {
    const salvaged = salvageResearchBrief({
      objective: 'Research production-grade resilience patterns for an order lifecycle service.',
      scope: 'Focus on messaging, retries, and idempotency. Exclude frontend work.',
    });

    expect(salvaged?.known).toBe('');
  });

  test('returns null when a non-length requirement is violated', () => {
    expect(
      salvageResearchBrief({
        objective: 'too short',
        scope: 'Focus on messaging, retries, and idempotency. Exclude frontend work.',
      }),
    ).toBeNull();
  });

  test('returns null when required fields are missing or malformed', () => {
    expect(salvageResearchBrief({ scope: 'Only a scope, no objective at all.' })).toBeNull();
    expect(salvageResearchBrief(null)).toBeNull();
    expect(salvageResearchBrief('not an object')).toBeNull();
  });
});
