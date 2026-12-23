import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ModelInfo } from '../types';

class MemoryStorage {
  private store = new Map<string, string>();

  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

const model = (id: string): ModelInfo => ({
  id,
  object: 'model',
  created: 0,
  owned_by: 'openjarvis',
});

beforeEach(() => {
  vi.resetModules();
  (globalThis as unknown as { localStorage: MemoryStorage }).localStorage =
    new MemoryStorage();
});

afterEach(() => {
  (globalThis as unknown as { localStorage?: MemoryStorage }).localStorage =
    undefined;
});

describe('setModels', () => {
  it('does not select an embedding-only model', async () => {
    const { useAppStore } = await import('./store');

    useAppStore.getState().setModels([model('nomic-embed-text')]);

    expect(useAppStore.getState().selectedModel).toBe('');
  });

  it('clears a missing selection when no chat fallback exists', async () => {
    const { useAppStore } = await import('./store');
    useAppStore.getState().setSelectedModel('deleted-chat-model');

    useAppStore.getState().setModels([model('nomic-embed-text')]);

    expect(useAppStore.getState().selectedModel).toBe('');
  });

  it('replaces an embedding selection with an available chat model', async () => {
    const { useAppStore } = await import('./store');
    useAppStore.getState().setSelectedModel('all-minilm:latest');

    useAppStore.getState().setModels([
      model('all-minilm:latest'),
      model('qwen3.5:4b'),
    ]);

    expect(useAppStore.getState().selectedModel).toBe('qwen3.5:4b');
  });

  it('keeps a direct cloud model selected even though /v1/models omits it', async () => {
    const { useAppStore } = await import('./store');
    useAppStore.getState().setSelectedModel('gpt-6.2-sol');

    useAppStore.getState().setModels([model('qwen3.5:9b'), model('qwen3.5:4b')]);

    expect(useAppStore.getState().selectedModel).toBe('gpt-6.2-sol');
  });

  it('prefers the server default cloud model when nothing is selected', async () => {
    const { useAppStore } = await import('./store');
    useAppStore.getState().setServerInfo({
      model: 'gpt-6.2-sol',
      agent: 'simple',
      engine: 'multi',
    });

    useAppStore.getState().setModels([
      { ...model('nvidia/llama-3.3-nemotron-super-49b-v1.5'), owned_by: 'nim' },
    ]);

    expect(useAppStore.getState().selectedModel).toBe('gpt-6.2-sol');
  });
});
