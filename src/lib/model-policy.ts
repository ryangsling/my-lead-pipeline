// Only accept explicit model families. A routing alias could select an unreviewed model.
const family = /^(?:(?:openai|anthropic|meta|meta-llama|moonshotai|deepseek-ai|deepseek|xai|groq|cerebras|qwen|mistralai)\/)?(?:gpt|o[134]|claude|llama|kimi|deepseek|grok|muse|qwen|mistral|mixtral|chat-latest)(?:[0-9._:-][a-z0-9._:-]*)?$/i;

export function approvedModel(model: string) {
  return family.test(model);
}
