import { describe, expect, it } from 'vitest'
import { addMonthsISO, bolloAutoExpiry, nextBillingDate, patenteExpiry, warrantyExpiry } from './deadlineEngine'
import { amountToInput, formatDate, parseAmount } from './format'
import { errorMessage } from './errors'
import { emptyDraft, findDuplicate, normalizeDraft, sameName } from './drafts'
import { messageText, senderName } from './gmail'
import type { ExistingRecords } from './drafts'
import type { Subscription, Voucher } from '../types'

describe('date', () => {
  it('resta nel mese giusto quando il giorno non esiste', () => {
    expect(addMonthsISO('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonthsISO('2024-02-29', 12)).toBe('2025-02-28')
    expect(warrantyExpiry('2024-08-31', 6)).toBe('2025-02-28')
    expect(patenteExpiry('2024-02-29', '1990-01-01')).toBe('2034-02-28')
    expect(bolloAutoExpiry('2024-02-29')).toBe('2025-02-28')
  })
  it('un addebito il 31 non scivola dopo febbraio', () => {
    expect(nextBillingDate('2026-01-31', 'monthly', '2026-02-01')).toBe('2026-02-28')
    expect(nextBillingDate('2026-01-31', 'monthly', '2026-03-01')).toBe('2026-03-31')
    expect(nextBillingDate('2026-01-15', 'annual', '2026-01-15')).toBe('2026-01-15')
  })
  it('formatta in italiano', () => expect(formatDate('2026-03-01')).toBe('01/03/2026'))
})

describe('importi', () => {
  it.each([
    ['1.234,56', 1234.56], ['12,5', 12.5], ['12.50', 12.5], ['1.234', 1234],
    ['€ 9,99', 9.99], ['0.125', 0.13], ['20%', 20], ['1.234.567', 1234567],
  ])('%s', (input, expected) => expect(parseAmount(input)).toBe(expected))
  it.each(['', 'abc', '12,3,4', '-5', '1.2.3'])('rifiuta "%s"', (s) => expect(parseAmount(s)).toBeNull())
  it('andata e ritorno', () => expect(parseAmount(amountToInput(1234.5))).toBe(1234.5))
})

describe('errori', () => {
  it('legge gli errori Supabase che non sono istanze di Error', () => {
    expect(errorMessage({ message: 'Persona fuori scope' }, 'x')).toBe('Persona fuori scope')
    expect(errorMessage(undefined, 'x')).toBe('x')
  })
})

describe('bozze', () => {
  const none: ExistingRecords = { vouchers: [], receipts: [], warranties: [], subscriptions: [], deadlines: [] }

  it('ripulisce i dati del modello', () => {
    const d = normalizeDraft({
      kind: 'voucher', merchant: ' IKEA ', amount: '1234.50', due_date: '2026-02-30',
      document_date: '2026-02-28', voucher_type: 'inventato', currency: 'euro',
    })
    expect(d).toMatchObject({
      merchant: 'IKEA', amount: 1234.5, due_date: '', document_date: '2026-02-28',
      voucher_type: 'altro', currency: 'EUR', confidence: 'medium',
    })
  })
  it('scarta le voci irriconoscibili', () => {
    expect(normalizeDraft(null)).toBeNull()
    expect(normalizeDraft({ kind: 'altro', title: 'x' })).toBeNull()
    expect(normalizeDraft({ kind: 'toString', title: 'x' })).toBeNull()
    expect(normalizeDraft({ kind: 'receipt' })).toBeNull()
  })
  it('riconosce i doppioni', () => {
    const subs = [{ name: 'Netflix Standard', provider: null, status: 'active' }] as Subscription[]
    const draft = { ...emptyDraft('subscription'), merchant: 'Netflix', title: 'Netflix' }
    expect(findDuplicate(draft, { ...none, subscriptions: subs })).toBe('Netflix Standard')
    expect(findDuplicate({ ...draft, merchant: 'Spotify', title: 'Spotify' }, { ...none, subscriptions: subs })).toBeNull()
    const vouchers = [{ issuer: 'IKEA', code: 'AB-12 3', amount: 10, expiry_date: null }] as Voucher[]
    expect(findDuplicate({ ...emptyDraft('voucher'), merchant: 'Ikea', code: 'ab123' }, { ...none, vouchers })).toBe('IKEA')
    expect(sameName('A', 'Amazon')).toBe(false)
    expect(sameName('', '')).toBe(false)
  })
})

describe('gmail', () => {
  it('estrae il testo da un messaggio annidato, in UTF-8', () => {
    const body = `Il tuo abbonamento è attivo, 9,99 € al mese. https://x.it/${'a'.repeat(50)}\n\n\n${'parola '.repeat(40)}`
    const bytes = new TextEncoder().encode(body)
    const data = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    const out = messageText({
      mimeType: 'multipart/mixed',
      parts: [{ mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/plain', body: { data } }] }],
    })
    expect(out).toMatch(/^Il tuo abbonamento è attivo, 9,99 € al mese\.\nparola/)
    expect(out).not.toContain('http')
  })
  it('nome del mittente', () => {
    expect(senderName('"Netflix" <info@netflix.com>')).toBe('Netflix')
    expect(senderName('<info@netflix.com>')).toBe('info@netflix.com')
  })
})
