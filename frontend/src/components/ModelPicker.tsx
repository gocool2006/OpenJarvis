import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Cloud, Cpu, Key, Loader2, Search } from 'lucide-react';
import { getServerCloudStatus, preloadModel, type CloudKeyStatus } from '../lib/api';
import { CLOUD_PROVIDERS, findCloudModel } from '../lib/cloud-models';
import { useAppStore } from '../lib/store';
import type { ModelInfo } from '../types';

const NIM_OWNER = 'nim';

const VENDOR_NAMES: Record<string, string> = {
  nvidia: 'NVIDIA',
  google: 'Google',
  qwen: 'Qwen',
  minimaxai: 'MiniMax',
  moonshotai: 'Moonshot AI',
  bigcode: 'BigCode',
  fastino: 'Fastino',
  'perplexity-ai': 'Perplexity',
  poolside: 'Poolside',
  'stepfun-ai': 'StepFun',
  thinkingmachines: 'Thinking Machines',
  'z-ai': 'Z AI',
};

function nimVendorName(id: string): string {
  const prefix = id.includes('/') ? id.split('/')[0] : 'other';
  const known = VENDOR_NAMES[prefix];
  if (known) return known;
  return prefix.charAt(0).toUpperCase() + prefix.slice(1);
}

/**
 * Click-to-pick model dropdown for the chat header.
 *
 * Every model the server knows about is listed, grouped into categories:
 * local installed models, cloud models per provider (OpenAI, Google, ...)
 * and NVIDIA NIM models grouped by vendor. Providers without a server-side
 * API key are marked "Key needed" but still listed so the full catalogue is
 * visible in one place. Selecting any row switches immediately and remembers
 * the choice as the default for the next visit.
 */
export function ModelPicker() {
  const models = useAppStore((s) => s.models);
  const selectedModel = useAppStore((s) => s.selectedModel);
  const serverInfo = useAppStore((s) => s.serverInfo);
  const modelLoading = useAppStore((s) => s.modelLoading);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [nimOpen, setNimOpen] = useState(true);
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
  const filteredNim = nimModels.filter(
    (m) => matches(m.id) || matches(nimVendorName(m.id)),
  );

  const nimGroups = useMemo(() => {
    const groups = new Map<string, ModelInfo[]>();
    for (const model of filteredNim) {
      const vendor = nimVendorName(model.id);
      const list = groups.get(vendor);
      if (list) list.push(model);
      else groups.set(vendor, [model]);
    }
    return [...groups.entries()]
      .map(([vendor, items]) => ({ vendor, items }))
      .sort((a, b) => b.items.length - a.items.length || a.vendor.localeCompare(b.vendor));
  }, [filteredNim]);

  const statusKnown = cloudStatus !== null;
  const selectedCloud = findCloudModel(selectedModel);
  const isNimSelection =
    !selectedCloud && !!selectedModel && nimModels.some((m) => m.id === selectedModel);
  const displayModel = selectedModel || serverInfo?.model || 'Select model';

  // Which API key (if any) the selected model still needs on the server.
  let missingKey: string | null = null;
  if (statusKnown) {
    if (selectedCloud && !cloudStatus?.[selectedCloud.provider.envKey]) {
      missingKey = selectedCloud.provider.envKey;
    } else if (isNimSelection && !cloudStatus?.NIM_API_KEY) {
      missingKey = 'NIM_API_KEY';
    }
  }
  const needsKey = missingKey !== null;

  const readyCloudCount = statusKnown
    ? CLOUD_PROVIDERS.filter((p) => cloudStatus?.[p.envKey]).length
    : null;

  const cloudGroups = CLOUD_PROVIDERS.map((provider) => {
    const providerMatches = matches(provider.name);
    const visibleModels = provider.models.filter(
      (m) => providerMatches || matches(m.id) || matches(m.desc),
    );
    const ready = statusKnown && !!cloudStatus?.[provider.envKey];
    return { provider, ready, visibleModels };
  }).filter((g) => g.visibleModels.length > 0);

  const hasAnyResult =
    filteredInstalled.length > 0 || cloudGroups.length > 0 || filteredNim.length > 0;
  const nimExpanded = nimOpen || q.length > 0;
  const showNimSection = nimModels.length > 0 && (!q || filteredNim.length > 0);
  const showLocalSection = !q || filteredInstalled.length > 0;

  const keyBadge = (ready: boolean) => (
    <span
      className="text-[9px] px-1.5 py-px rounded-full whitespace-nowrap"
      style={ready
        ? {
            color: 'var(--color-success)',
            background: 'color-mix(in srgb, var(--color-success) 10%, transparent)',
          }
        : {
            color: 'var(--color-warning)',
            background: 'color-mix(in srgb, var(--color-warning) 12%, transparent)',
          }}
    >
      {ready ? 'Ready' : 'Key needed'}
    </span>
  );

  const renderRow = (
    id: string,
    owner: string,
    opts: { desc?: string; cloud?: boolean; needsKey?: boolean } = {},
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
        {opts.needsKey && (
          <Key size={11} style={{ color: 'var(--color-warning)', flexShrink: 0 }} />
        )}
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
        {modelLoading ? (
          <Loader2 size={13} className="animate-spin" style={{ color: 'var(--color-accent)' }} />
        ) : selectedCloud || isNimSelection ? (
          <Cloud size={13} style={{ color: 'var(--color-accent)' }} />
        ) : (
          <Cpu size={13} />
        )}
        <span className="truncate" style={{ color: 'var(--color-text)', fontWeight: 500 }}>
          {displayModel}
        </span>
        {needsKey && (
          <span title={`Needs ${missingKey} on the server`} className="flex items-center" style={{ flexShrink: 0 }}>
            <Key size={11} style={{ color: 'var(--color-warning)' }} />
          </span>
        )}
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
            width: 350,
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
                placeholder="Search all models..."
                className="flex-1 bg-transparent outline-none text-xs"
                style={{ color: 'var(--color-text)' }}
              />
            </div>
          </div>

          <div className="overflow-y-auto py-1" style={{ maxHeight: 420 }}>
            {!hasAnyResult ? (
              <div className="px-3 py-4 text-center text-xs" style={{ color: 'var(--color-text-tertiary)' }}>
                No models match &ldquo;{query.trim()}&rdquo;
              </div>
            ) : (
              <>
                {showLocalSection && (
                  <div>
                    {sectionHeader(
                      'Local models',
                      `${installedModels.length} installed`,
                    )}
                    {filteredInstalled.length === 0 ? (
                      <div className="px-3 pb-1.5 text-[11px]" style={{ color: 'var(--color-text-tertiary)' }}>
                        No local models on this server
                      </div>
                    ) : (
                      filteredInstalled.map((model: ModelInfo) =>
                        renderRow(model.id, model.owned_by, {
                          cloud: model.owned_by === 'litellm',
                        }),
                      )
                    )}
                  </div>
                )}

                {cloudGroups.length > 0 && (
                  <div style={{ borderTop: '1px solid var(--color-border)', marginTop: 4 }}>
                    {sectionHeader(
                      'Cloud models',
                      readyCloudCount !== null
                        ? `${readyCloudCount} of ${CLOUD_PROVIDERS.length} providers ready`
                        : undefined,
                    )}
                    {cloudGroups.map(({ provider, ready, visibleModels }) => (
                      <div key={provider.name}>
                        <div className="flex items-center gap-1.5 px-3 pt-1.5 pb-0.5 min-w-0">
                          <span className="text-[10px] font-medium shrink-0" style={{ color: 'var(--color-text-secondary)' }}>
                            {provider.name}
                          </span>
                          {statusKnown && keyBadge(ready)}
                          {statusKnown && !ready && (
                            <span
                              className="text-[9px] truncate"
                              style={{ color: 'var(--color-text-tertiary)', opacity: 0.8 }}
                              title={`Set ${provider.envKey} in the server environment to enable these models`}
                            >
                              set {provider.envKey} on server
                            </span>
                          )}
                        </div>
                        {visibleModels.map((model) =>
                          renderRow(model.id, 'cloud', {
                            desc: model.desc,
                            cloud: true,
                            needsKey: statusKnown && !ready,
                          }),
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {showNimSection && (
                  <div style={{ borderTop: '1px solid var(--color-border)', marginTop: 4 }}>
                    <button
                      type="button"
                      onClick={() => setNimOpen((v) => !v)}
                      className="w-full flex items-center gap-1.5 px-3 pt-2 pb-1 cursor-pointer"
                    >
                      <span className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-tertiary)' }}>
                        NVIDIA NIM ({q ? filteredNim.length : nimModels.length})
                      </span>
                      {statusKnown && keyBadge(!!cloudStatus?.NIM_API_KEY)}
                      <span className="flex-1" />
                      <ChevronDown
                        size={12}
                        style={{
                          color: 'var(--color-text-tertiary)',
                          transform: nimExpanded ? 'rotate(180deg)' : 'none',
                          transition: 'transform 120ms',
                        }}
                      />
                    </button>
                    {nimExpanded && nimGroups.map(({ vendor, items }) => (
                      <div key={vendor}>
                        <div className="px-4 pt-1.5 pb-0.5 text-[10px] font-medium" style={{ color: 'var(--color-text-tertiary)' }}>
                          {vendor} ({items.length})
                        </div>
                        {items.map((model) =>
                          renderRow(model.id, NIM_OWNER, {
                            cloud: true,
                            needsKey: statusKnown && !cloudStatus?.NIM_API_KEY,
                          }),
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div
            className="flex items-center justify-between gap-2 px-3 py-2 text-[10px]"
            style={{ borderTop: '1px solid var(--color-border)', color: 'var(--color-text-tertiary)' }}
          >
            <span className="whitespace-nowrap">Click a model to switch</span>
            {missingKey ? (
              <span
                className="truncate"
                style={{ color: 'var(--color-warning)' }}
                title={`Set ${missingKey} on the server to use ${displayModel}`}
              >
                Needs {missingKey} on server
              </span>
            ) : readyCloudCount !== null ? (
              <span className="whitespace-nowrap">
                {readyCloudCount} cloud provider{readyCloudCount === 1 ? '' : 's'} ready
              </span>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
