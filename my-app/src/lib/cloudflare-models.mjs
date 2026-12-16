export const CLOUDFLARE_MODELS = [
  { value: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', label: 'Llama 3.3 70B' },
  { value: '@cf/meta/llama-3.1-8b-instruct', label: 'Llama 3.1 8B' },
]

export const DEFAULT_MODEL = CLOUDFLARE_MODELS[0].value

// Old widgets may still have a model from the previous provider.
export function cloudflareSettings(model = '') {
  const selected = CLOUDFLARE_MODELS.find(option => option.value === model)
  return { provider: /** @type {const} */ ('cloudflare'), model: selected?.value ?? DEFAULT_MODEL }
}

export function modelCandidates(model = '', strict = false) {
  const primary = cloudflareSettings(model).model
  return strict ? [primary] : [primary, ...CLOUDFLARE_MODELS.map(m => m.value).filter(id => id !== primary)]
}

// Firestore update paths treat dots as nested fields and reject slashes.
export function modelUsageKey(model) {
  return model.replace(/[./]/g, '_')
}
