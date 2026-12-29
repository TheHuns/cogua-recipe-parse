/** Prices are in USD per million tokens. Haiku's apply to prompts up to 100K tokens, far above our input limit. */
export const MODELS = {
  "claude-opus-5-6": { label: "Claude Opus 5.6", inputPrice: 4, outputPrice: 20 },
  "claude-sonnet-5-6": { label: "Claude Sonnet 5.6", inputPrice: 2, outputPrice: 10 },
  "claude-haiku-5-5": { label: "Claude Haiku 5.5", inputPrice: 0.1, outputPrice: 0.5 },
} as const;

export type ModelId = keyof typeof MODELS;

export const MODEL_IDS = Object.keys(MODELS) as [ModelId, ...ModelId[]];
export const DEFAULT_MODEL: ModelId = "claude-opus-5-6";
