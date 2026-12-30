/** Formattatori italiani: date DD/MM/YYYY, valuta €, numeri con virgola. */

const dateFmt = new Intl.DateTimeFormat('it-IT', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  // Le date ISO senza ora sono interpretate come UTC: senza questo, a ovest di
  // Greenwich si vedrebbe il giorno prima.
  timeZone: 'UTC',
})

const currencyFmt = new Intl.NumberFormat('it-IT', {
  style: 'currency',
    // Per l'italiano Intl ometterebbe il punto: "1234,56 €".
    useGrouping: 'always',
  currency: 'EUR',
})

const numberFmt = new Intl.NumberFormat('it-IT', {
  maximumFractionDigits: 2,
})

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  return dateFmt.format(new Date(iso))
}

export function formatCurrency(
  amount: number | string | null | undefined,
  currency = 'EUR',
): string {
  if (amount == null || amount === '') return '—'
  const n = typeof amount === 'string' ? Number(amount) : amount
  if (currency === 'EUR') return currencyFmt.format(n)
  return new Intl.NumberFormat('it-IT', { style: 'currency',
    // Per l'italiano Intl ometterebbe il punto: "1234,56 €".
    useGrouping: 'always', currency }).format(n)
}

export function formatNumber(n: number | null | undefined): string {
  if (n == null) return '—'
  return numberFmt.format(n)
}

/**
 * Legge un importo scritto all'italiana ("1.234,56", "€ 12,5") o con il punto
 * decimale ("12.50"). Restituisce `null` se non è un numero: chi chiama deve
 * segnalarlo, mai salvarlo come zero.
 */
export function parseAmount(input: string): number | null {
  let s = input.replace(/[\s€%]/g, '')
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  // "1.234" o "1.234.567": punti delle migliaia
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(s)) return null
  return Math.round(Number(s) * 100) / 100
}

/** Importo da mostrare in un campo di testo, con la virgola. */
export function amountToInput(amount: number | string | null | undefined): string {
  if (amount == null) return ''
  // 499.9 → "499,90", 25 → "25"
  const text = String(amount)
  return text.replace(/\.(\d+)$/, (_, d: string) => `,${d.padEnd(2, '0')}`)
}
