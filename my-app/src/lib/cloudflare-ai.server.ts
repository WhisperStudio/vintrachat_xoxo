import { cloudflareSettings, modelCandidates } from './cloudflare-models.mjs'

export function cloudflareConfigured() {
  return Boolean(process.env.CLOUDFLARE_API_TOKEN?.trim() &&
    /^[a-f0-9]{32}$/i.test(process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || ''))
}

export class WorkersAIError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

type RequestOptions = {
  model?: string
  system: string
  input: string
  schema: Record<string, unknown>
  maxTokens: number
  timeoutMs: number
}

export async function runWorkersAI(options: RequestOptions): Promise<Record<string, unknown>> {
  if (!cloudflareConfigured()) throw new WorkersAIError(500, 'Workers AI credentials missing or invalid')
  const account = process.env.CLOUDFLARE_ACCOUNT_ID!.trim()
  const { model } = cloudflareSettings(options.model)
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(options.timeoutMs),
    headers: {
      Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN!.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messages: [
        { role: 'system', content: options.system },
        { role: 'user', content: options.input },
      ],
      temperature: 0,
      max_tokens: options.maxTokens,
      response_format: { type: 'json_schema', json_schema: options.schema },
    }),
  })
  // Never forward raw provider errors, which can contain customer input.
  if (!response.ok) throw new WorkersAIError(response.status, `Workers AI HTTP ${response.status}`)
  const payload = await response.json().catch(() => null)
  const output = payload?.result?.response
  if (payload?.success === true && output) {
    try {
      const value = typeof output === 'string' ? JSON.parse(output) : output
      if (value && typeof value === 'object' && !Array.isArray(value)) return value
    } catch {
      // Truncated generations are not usable even when the HTTP request succeeded.
    }
  }
  throw new WorkersAIError(502, 'Invalid Workers AI response')
}

export async function generateChatReply(system: string, input: string, model: string, strict: boolean) {
  if (!cloudflareConfigured()) throw new WorkersAIError(500, 'Workers AI credentials missing or invalid')
  const candidates = modelCandidates(model, strict)
  // Explicit language cues reduce verbatim copying of Norwegian facts in English answers.
  const language = /\b(?:what|how|when|where|which|why|could you|can you|do you|are you|i need|i want|please)\b/i.test(input)
    ? 'The visitor is asking in English. Write the entire reply in English, translating any Norwegian facts. Keep numbers and currency unchanged.'
    : 'For Norwegian questions, reply in natural Norwegian Bokmål.'
  for (const candidate of candidates) {
    try {
      const { reply, needsHumanSupport, complexUncertainty } = await runWorkersAI({
        model: candidate, input, timeoutMs: 25_000, maxTokens: 768,
        system: `You are a multilingual customer service assistant.\n${system}\n${language}\nReturn only a JSON object {"reply":"...","needsHumanSupport":false,"complexUncertainty":false}.`,
        schema: {
          type: 'object',
          properties: {
            needsHumanSupport: { type: 'boolean' },
            complexUncertainty: { type: 'boolean' },
            reply: { type: 'string' },
          },
          required: ['needsHumanSupport', 'complexUncertainty', 'reply'],
        },
      })
      if (typeof reply !== 'string' || !reply.trim() ||
          typeof needsHumanSupport !== 'boolean' || typeof complexUncertainty !== 'boolean') {
        throw new WorkersAIError(502, 'Invalid Workers AI chat fields')
      }
      return { reply: reply.trim(), needsHumanSupport, complexUncertainty, modelUsed: candidate }
    } catch (error) {
      if (candidate === candidates.at(-1) ||
          (error instanceof WorkersAIError && [401, 403].includes(error.status))) throw error
    }
  }
  throw new WorkersAIError(503, 'No Workers AI model available')
}
