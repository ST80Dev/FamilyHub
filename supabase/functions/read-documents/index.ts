/**
 * Edge Function `read-documents`: legge una foto, un PDF, un testo o un gruppo
 * di email e restituisce le voci da registrare. Non scrive nulla nei dati
 * dell'utente: le proposte vengono confermate nell'app.
 *
 * Secret richiesti: ANTHROPIC_API_KEY.
 * Facoltativi: ANTHROPIC_MODEL, AI_DAILY_LIMIT_USER, AI_DAILY_LIMIT_TOTAL.
 */
import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@supabase/supabase-js'
import {
  BadRequest, buildContent, keepKnownSources, OUTPUT_SCHEMA, parseRequest, systemPrompt,
} from './extract.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

const limit = (name: string, fallback: number) => Number(Deno.env.get(name)) || fallback

/** Data di oggi in Italia: la funzione gira in UTC. */
const todayInItaly = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date())

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { error: 'Metodo non consentito.' })

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) {
    return reply(503, { code: 'not_configured', error: 'La lettura automatica non è ancora attiva.' })
  }

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  )
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: auth } = await admin.auth.getUser(token)
  if (!auth?.user) return reply(401, { error: 'Sessione scaduta: accedi di nuovo.' })

  try {
    const input = parseRequest(await req.json().catch(() => null))

    const { data: allowed, error: quotaError } = await admin.rpc('consume_ai_quota', {
      p_user: auth.user.id,
      p_user_limit: limit('AI_DAILY_LIMIT_USER', 60),
      p_global_limit: limit('AI_DAILY_LIMIT_TOTAL', 200),
    })
    if (quotaError) throw quotaError
    if (!allowed) {
      return reply(429, { error: 'Limite giornaliero di letture raggiunto: riprova domani.' })
    }

    const model = Deno.env.get('ANTHROPIC_MODEL') || 'claude-opus-5-6'
    const client = new Anthropic({ apiKey })
    const message = await client.beta.messages
      .stream({
        model,
        max_tokens: 16000,
        system: systemPrompt(todayInItaly()),
        messages: [{ role: 'user', content: buildContent(input) }],
        output_config: {
          effort: 'medium',
          format: { type: 'json_schema', schema: OUTPUT_SCHEMA },
        },
        // Haiku non ha il ripiego lato server in caso di rifiuto.
        ...(model.includes('haiku')
          ? {}
          : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
      })
      .finalMessage()

    if (message.stop_reason !== 'end_turn') {
      console.error('stop_reason', message.stop_reason)
      return reply(422, { error: 'Non riesco a leggere questo documento. Prova con una foto più nitida.' })
    }
    const text = message.content.findLast((b) => b.type === 'text')?.text ?? ''
    const { items } = JSON.parse(text)
    return reply(200, { items: keepKnownSources(input, items) })
  } catch (err) {
    if (err instanceof BadRequest) return reply(400, { error: err.message })
    // Solo il tipo d'errore nei log: mai il contenuto di documenti o email.
    if (err instanceof Anthropic.APIError) {
      console.error('anthropic', err.status, err.type)
      if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
        return reply(503, { code: 'not_configured', error: 'La chiave del servizio di lettura non è valida.' })
      }
      if (err instanceof Anthropic.BadRequestError) {
        return reply(422, { error: 'Il servizio non accetta questo file. Prova con una foto o un altro PDF.' })
      }
      return reply(502, { error: 'Il servizio di lettura è momentaneamente occupato. Riprova tra poco.' })
    }
    console.error('read-documents', err instanceof Error ? err.name : 'errore')
    return reply(500, { error: 'Errore imprevisto durante la lettura.' })
  }
})
