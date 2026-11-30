const { callStructured } = require('../providers/openai/adapter');
const { callAndValidate } = require('../tools/outputValidation');
const { SUGGESTED_ACTION_SCHEMA } = require('../tools/suggestedActionSchema');

// Calls the provider adapter with the resolved prompt + assembled context +
// schema, validates the output, and returns the structured result or null.
// options.onUsage (optional): called with the OpenAI token counts of each call
// (counts only). Without it the request is exactly as before.
async function classify(prompt, context, options) {
  const callOptions = options && options.onUsage ? { onUsage: options.onUsage } : undefined;
  return callAndValidate((systemPromptSuffix) =>
    callStructured(prompt, context, SUGGESTED_ACTION_SCHEMA, prompt.modelTier, systemPromptSuffix, callOptions)
  );
}

module.exports = { classify };
