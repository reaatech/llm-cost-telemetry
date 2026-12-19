import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSpansInput } from './input.js';

const readFile = vi.hoisted(() => vi.fn());

vi.mock('node:fs/promises', () => ({ readFile }));

describe('loadSpansInput', () => {
  beforeEach(() => {
    readFile.mockReset();
  });

  it('validates spans and preserves telemetry', async () => {
    readFile.mockResolvedValue(
      JSON.stringify([
        {
          provider: 'perplexity',
          model: 'sonar',
          inputTokens: 10,
          outputTokens: 5,
          costUsd: 0.01,
          timestamp: '2026-01-01T00:00:00.000Z',
          telemetry: { tenant: 'acme' },
        },
      ]),
    );

    const spans = await loadSpansInput('spans.json');
    expect(spans[0]).toMatchObject({
      provider: 'perplexity',
      telemetry: { tenant: 'acme' },
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
    });
  });

  it.each([
    ['negative token counts', { inputTokens: -1 }],
    ['non-finite costs', { costUsd: 'not-a-number' }],
    ['unsupported providers', { provider: 'unknown' }],
  ])('rejects %s', async (_name, override) => {
    readFile.mockResolvedValue(
      JSON.stringify([
        {
          provider: 'openai',
          model: 'gpt-4',
          inputTokens: 10,
          outputTokens: 5,
          costUsd: 0.01,
          ...override,
        },
      ]),
    );

    await expect(loadSpansInput('spans.json')).rejects.toThrow();
  });
});
