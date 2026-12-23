import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Cloud, Cpu, Loader2, Search } from 'lucide-react';
import { getServerCloudStatus, preloadModel, type CloudKeyStatus } from '../lib/api';
import { CLOUD_PROVIDERS, findCloudModel } from '../lib/cloud-models';
import { useAppStore } from '../lib/store';
import type { ModelInfo } from '../types';

const NIM_OWNER = 'nim';

/**
 * Click-to-pick model dropdown for the chat header.
 *
 * Lists cloud models (grouped by provider, with live key status from the
 * server), local/installed models from `/v1/models`, and collapsible NIM
 * entries. Selecting a model switches immediately and remembers it as the
 * default for the next visit.
 */
export function ModelPicker() {
  const models = useAppStore((s) => s.models);
  const selectedModel = useAppStore((s) => s.selectedModel);
  const serverInfo = useAppStore((s) => s.serverInfo);
  const modelLoading = useAppStore((s) => s.modelLoading);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [showNim, setShowNim] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<CloudKeyStatus | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
  }, []);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, close]);

  // Refresh which cloud providers have keys configured each time we open.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getServerCloudStatus().then((status) => {
      if (!cancelled) setCloudStatus(status);
    });
    return () => { cancelled = true; };
  }, [open]);

  const choose = useCallback(async (modelId: string, owner: string) => {
    const state = useAppStore.getState();
    const previous = state.selectedModel;
    state.setSelectedModel(modelId);
    state.updateSettings({ defaultModel: modelId });
    setOpen(false);
    setQuery('');
    if (modelId === previous) return;

    const { setModelLoading, addLogEntry } = useAppStore.getState();
    setModelLoading(true);
    addLogEntry({
      timestamp: Date.now(), level: 'info', category: 'model',
      message: `Switching to ${modelId}...`,
    });
    try {
      await preloadModel(modelId, owner);
      addLogEntry({
        timestamp: Date.now(), level: 'info', category: 'model',
        message: `${modelId} loaded`,
      });
    } catch (e: any) {
      addLogEntry({
        timestamp: Date.now(), level: 'error', category: 'model',
        message: `Failed to load ${modelId}: ${e.message}`,
      });
    } finally {
      setModelLoading(false);
    }
  }, []);

  const q = query.trim().toLowerCase();
  const matches = (text: string) => !q || text.toLowerCase().includes(q);

  const installedModels = useMemo(
    () => models.filter((m) => m.owned_by !== NIM_OWNER),
    [models],
  );
  const nimModels = useMemo(
    () => models.filter((m) => m.owned_by === NIM_OWNER),
    [models],
  );
  const filteredInstalled = installedModels.filter((m) => matches(m.id));
  const filteredNim = nimModels.filter((m) => matches(m.id));
  const nimVisible = showNim || q.length > 0;

  const selectedCloud = findCloudModel(selectedModel);
  const isCloudSelection = !!selectedCloud;
  const displayModel = selectedModel || serverInfo?.model || 'Select model';

  const configuredCloudCount = cloudStatus
    ? CLOUD_PROVIDERS.filter((p) => cloudStatus[p.envKey]).length
    : null;
  const cloudFirst = isCloudSelection || (configuredCloudCount ?? 0) > 0;

  const cloudGroups = CLOUD_PROVIDERS.map((provider) => {
    const statusKnown = cloudStatus !== null;
    const ready = statusKnown && !!cloudStatus[provider.envKey];
    const configured = !statusKnown || ready;
    const providerMatches = matches(provider.name);
    const visibleModels = provider.models.filter(
      (m) => providerMatches || matches(m.id) || matches(m.desc),
    );
    return { provider, configured, ready, statusKnown, visibleModels, providerMatches };
  }).sort((a, b) => Number(b.configured) - Number(a.configured));

  const hasCloudResults = cloudGroups.some(
    (g) => (g.configured && g.visibleModels.length > 0) || (!g.configured && q && (g.providerMatches || g.visibleModels.length > 0)),
  );
  const hasAnyResult = hasCloudResults || filteredInstalled.length > 0 || filteredNim.length > 0;

  const renderRow = (
    id: string,
    owner: string,
    opts: { desc?: string; cloud?: boolean } = {},
  ) => {
    const active = id === selectedModel;
    return (
      <button
        key={`${owner}:${id}`}
        type="button"
        role="option"
        aria-selected={active}
        onClick={() => void choose(id, owner)}
        className="w-full flex items-center gap-2 px-3 py-1.5 text-left cursor-pointer transition-colors"
        style={{ background: active ? 'var(--color-accent-subtle)' : 'transparent' }}
        onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = 'var(--color-bg-secondary)'; }}
        onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = 'transparent'; }}
      >
        <span style={{ color: active ? 'var(--color-accent)' : 'var(--color-text-tertiary)', flexShrink: 0 }}>
          {opts.cloud ? <Cloud size={13} /> : <Cpu size={13} />}
        </span>
        <span className="flex-1 min-w-0">
          <span
            className="block text-xs truncate"
            style={{
              color: active ? 'var(--color-accent)' : 'var(--color-text)',
              fontWeight: active ? 500 : 400,
            }}
          >
            {id}
          </span>
          {opts.desc && (
            <span className="block text-[10px] truncate" style={{ color: 'var(--color-text-tertiary)' }}>
              {opts.desc}
            </span>
          )}
        </span>
        {active && <Check size={13} style={{ color: 'var(--color-accent)', flexShrink: 0 }} />}
      </button>
    );
  };

  const sectionHeader = (label: string, extra?: string) => (
    <div className="flex items-center justify-between px-3 pt-2 pb-1">
      <span className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-tertiary)' }}>
        {label}
      </span>
      {extra && (
        <span className="text-[10px]" style={{ color: 'var(--color-text-tertiary)' }}>
          {extra}
        </span>
      )}
    </div>
  );

  const cloudSection = hasCloudResults ? (
    <div>
      {sectionHeader('Cloud models')}
      {cloudGroups.map(({ provider, configured, ready, visibleModels, providerMatches }) => {
        if (!configured) {
          if (q && !providerMatches && visibleModels.length === 0) return null;
          return (
            <div
              key={provider.name}
              className="flex items-center gap-2 px-3 py-1 text-[11px]"
              style={{ color: 'var(--color-text-tertiary)' }}
            >
              <Cloud size={12} style={{ flexShrink: 0 }} />
              <span className="truncate">
                {provider.name} — not configured{' '}
                <span style={{ opacity: 0.7 }}>(set {provider.envKey} on the server)</span>
              </span>
            </div>
          );
        }
        if (visibleModels.length === 0) return null;
        return (
          <div key={provider.name}>
            <div className="flex items-center gap-1.5 px-3 pt-1.5 pb-0.5">
              <span className="text-[10px] font-medium" style={{ color: 'var(--color-text-tertiary)' }}>
                {provider.name}
              </span>
              {ready && (
                <span
                  className="text-[9px] px-1.5 rounded-full"
                  style={{
                    color: 'var(--color-success)',
                    background: 'color-mix(in srgb, var(--color-success) 10%, transparent)',
                  }}
                >
                  Ready
                </span>
              )}
            </div>
            {visibleModels.map((model) =>
              renderRow(model.id, 'cloud', { desc: model.desc, cloud: true }),
            )}
          </div>
        );
      })}
    </div>
  ) : null;

  const installedSection = (filteredInstalled.length > 0 || nimModels.length > 0) ? (
    <div>
      {sectionHeader(
        'Installed models',
        filteredInstalled.length > 0 ? String(filteredInstalled.length) : undefined,
      )}
      {filteredInstalled.length === 0 ? (
        q ? null : (
          <div className="px-3 py-1 text-[11px]" style={{ color: 'var(--color-text-tertiary)' }}>
            No local models
          </div>
        )
      ) : (
        filteredInstalled.map((model: ModelInfo) =>
          renderRow(model.id, model.owned_by, {
            cloud: model.owned_by === 'litellm',
          }),
        )
      )}
      {nimModels.length > 0 && (
        <div className="mt-1" style={{ borderTop: '1px solid var(--color-border)' }}>
          {q ? (
            filteredNim.length > 0 && (
              <>
                <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-tertiary)' }}>
                  NIM models ({filteredNim.length})
                </div>
                {filteredNim.map((model) =>
                  renderRow(model.id, model.owned_by, { cloud: true }),
                )}
              </>
            )
          ) : (
            <>
              <button
                type="button"
                onClick={() => setShowNim((v) => !v)}
                className="w-full flex items-center justify-between px-3 py-2 text-[11px] cursor-pointer"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                <span>{showNim ? 'Hide' : 'Show'} NIM models ({nimModels.length})</span>
                <ChevronDown
                  size={12}
                  style={{ transform: showNim ? 'rotate(180deg)' : 'none', transition: 'transform 120ms' }}
                />
              </button>
              {nimVisible && filteredNim.map((model) =>
                renderRow(model.id, model.owned_by, { cloud: true }),
              )}
            </>
          )}
        </div>
      )}
    </div>
  ) : null;

  const modelLoadingIndicator = modelLoading ? (
    <Loader2 size={13} className="animate-spin" style={{ color: 'var(--color-accent)' }} />
  ) : isCloudSelection ? (
    <Cloud size={13} style={{ color: 'var(--color-accent)' }} />
  ) : (
    <Cpu size={13} />
  );

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Choose model"
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex items-center gap-1.5 h-8 pl-2.5 pr-2 rounded-lg text-xs transition-colors cursor-pointer max-w-[220px] sm:max-w-[280px]"
        style={{
          background: open ? 'var(--color-bg-tertiary)' : 'var(--color-bg-secondary)',
          border: '1px solid var(--color-border)',
          color: 'var(--color-text-secondary)',
        }}
      >
        {modelLoadingIndicator}
        <span className="truncate" style={{ color: 'var(--color-text)', fontWeight: 500 }}>
          {displayModel}
        </span>
        <ChevronDown
          size={13}
          style={{
            flexShrink: 0,
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 120ms',
          }}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute right-0 top-full mt-1.5 z-50 rounded-xl overflow-hidden"
          style={{
            width: 340,
            maxWidth: 'calc(100vw - 24px)',
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <div className="p-2" style={{ borderBottom: '1px solid var(--color-border)' }}>
            <div
              className="flex items-center gap-2 px-2 py-1.5 rounded-lg"
              style={{ background: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)' }}
            >
              <Search size={13} style={{ color: 'var(--color-text-tertiary)', flexShrink: 0 }} />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search models..."
                className="flex-1 bg-transparent outline-none text-xs"
                style={{ color: 'var(--color-text)' }}
              />
            </div>
          </div>

          <div className="overflow-y-auto py-1.5" style={{ maxHeight: 380 }}>
            {!hasAnyResult ? (
              <div className="px-3 py-4 text-center text-xs" style={{ color: 'var(--color-text-tertiary)' }}>
                No models match &ldquo;{query.trim()}&rdquo;
              </div>
            ) : cloudFirst ? (
              <>{cloudSection}{installedSection}</>
            ) : (
              <>{installedSection}{cloudSection}</>
            )}
          </div>

          <div
            className="flex items-center justify-between gap-2 px-3 py-2 text-[10px]"
            style={{ borderTop: '1px solid var(--color-border)', color: 'var(--color-text-tertiary)' }}
          >
            <span>Click a model to switch</span>
            {configuredCloudCount !== null && (
              <span>
                {configuredCloudCount} cloud provider{configuredCloudCount === 1 ? '' : 's'} ready
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}