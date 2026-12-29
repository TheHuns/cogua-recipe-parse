import { MODELS, type ModelId } from "@/constants/models";

const TOKENS_PER_PRICE_UNIT = 1_000_000;

export type TokenUsage = { tokensIn: number; tokensOut: number };

export function calculateCostUsd(model: ModelId, { tokensIn, tokensOut }: TokenUsage): number {
  const { inputPrice, outputPrice } = MODELS[model];
  return (tokensIn * inputPrice + tokensOut * outputPrice) / TOKENS_PER_PRICE_UNIT;
}
