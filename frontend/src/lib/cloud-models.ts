/** Cloud provider definitions shown in the model pickers.
 *
 * Keep this list in sync with the provider ids supported by the backend
 * (`openjarvis/engine/cloud.py` and `openjarvis/server/cloud_router.py`).
 * The env key doubles as the identifier for server-side key availability
 * reported by `/v1/cloud/status`.
 */
export interface CloudProvider {
  name: string;
  envKey: string;
  models: Array<{ id: string; desc: string }>;
}

export const CLOUD_PROVIDERS: CloudProvider[] = [
  {
    name: 'OpenAI',
    envKey: 'OPENAI_API_KEY',
    models: [
      { id: 'gpt-6.3-astra', desc: 'GPT-6.3 Astra — flagship, hardest projects' },
      { id: 'gpt-6.2-astra', desc: 'GPT-6.2 Astra — reasoning for coding & computer use' },
      { id: 'gpt-6.2-sol', desc: 'GPT-6.2 Sol — everyday work, best price-performance' },
      { id: 'gpt-6.1-sol', desc: 'GPT-6.1 Sol — near-Astra performance, lower cost' },
      { id: 'gpt-6-astra', desc: 'GPT-6 Astra — original GPT-6 flagship' },
      { id: 'gpt-6-sol', desc: 'GPT-6 (Sol) — original GPT-6, agentic coding' },
      { id: 'gpt-5.6-sol', desc: 'GPT-5.6 (Sol) — flagship for complex professional work' },
    ],
  },
  {
    name: 'Google',
    envKey: 'GEMINI_API_KEY',
    models: [
      { id: 'gemini-4-carbon', desc: 'Gemini 4 Carbon — strongest reasoning' },
      { id: 'gemini-4-neon', desc: 'Gemini 4 Neon — frontier intelligence, fast' },
      { id: 'gemini-4-hydrogen', desc: 'Gemini 4 Hydrogen — fast & cost-efficient' },
      { id: 'gemini-4-argon', desc: 'Gemini 4 Argon — deprecated, routes to Carbon' },
    ],
  },
  {
    name: 'Anthropic',
    envKey: 'ANTHROPIC_API_KEY',
    models: [
      { id: 'claude-sonnet-4-6', desc: 'Claude Sonnet 4.6 — balanced' },
      { id: 'claude-opus-4-6', desc: 'Claude Opus 4.6 — most capable' },
      { id: 'claude-haiku-4-5', desc: 'Claude Haiku 4.5 — fastest' },
    ],
  },
  {
    name: 'OpenRouter',
    envKey: 'OPENROUTER_API_KEY',
    models: [
      { id: 'openrouter/auto', desc: 'Auto — best model for the task' },
      { id: 'openrouter/anthropic/claude-sonnet-4.5', desc: 'Claude Sonnet 4.5 via OpenRouter' },
      { id: 'openrouter/deepseek/deepseek-r1-0528', desc: 'DeepSeek R1 via OpenRouter' },
    ],
  },
  {
    name: 'Atlas Cloud',
    envKey: 'ATLASCLOUD_API_KEY',
    models: [
      { id: 'atlascloud/openai/gpt-4.1-mini', desc: 'GPT-4.1 Mini via Atlas Cloud' },
      { id: 'atlascloud/deepseek-ai/deepseek-v3.2', desc: 'DeepSeek V3.2 via Atlas Cloud' },
      { id: 'atlascloud/Qwen/Qwen3-235B-A22B-Instruct-2507', desc: 'Qwen3 235B via Atlas Cloud' },
    ],
  },
];

const CLOUD_MODEL_IDS = new Set(
  CLOUD_PROVIDERS.flatMap((provider) => provider.models.map((model) => model.id)),
);

/** True for model IDs offered by the Cloud Models list above. */
export function isCloudModelId(modelId: string): boolean {
  return CLOUD_MODEL_IDS.has(modelId);
}

export function findCloudModel(
  modelId: string,
): { provider: CloudProvider; model: { id: string; desc: string } } | null {
  for (const provider of CLOUD_PROVIDERS) {
    const model = provider.models.find((m) => m.id === modelId);
    if (model) return { provider, model };
  }
  return null;
}