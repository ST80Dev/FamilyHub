import type { ReceiptCategory } from '../types'
import type { IconTileTone } from '../components/ui/IconTile'

export interface ReceiptMeta {
  label: string
  icon: string
  tone: IconTileTone
}

export const RECEIPT_META: Record<ReceiptCategory, ReceiptMeta> = {
  spesa:          { label: 'Spesa',          icon: '🛒', tone: 'mint' },
  farmacia:       { label: 'Farmacia',       icon: '💊', tone: 'pink' },
  visite_mediche: { label: 'Visite mediche', icon: '🩺', tone: 'pink' },
  veterinario:    { label: 'Veterinario',    icon: '🐾', tone: 'lemon' },
  istruzione:     { label: 'Istruzione',     icon: '🎓', tone: 'sky' },
  sport:          { label: 'Sport',          icon: '⚽', tone: 'mint' },
  casa:           { label: 'Casa',           icon: '🏠', tone: 'lilac' },
  elettronica:    { label: 'Elettronica',    icon: '🔌', tone: 'sky' },
  abbigliamento:  { label: 'Abbigliamento',  icon: '👕', tone: 'lilac' },
  ristorazione:   { label: 'Ristorazione',   icon: '🍽️', tone: 'peach' },
  trasporti:      { label: 'Trasporti',      icon: '🚆', tone: 'sky' },
  altro:          { label: 'Altro',          icon: '🧾', tone: 'lemon' },
}

export const RECEIPT_CATEGORIES = Object.keys(RECEIPT_META) as ReceiptCategory[]

/** Categorie che di norma si portano in detrazione nel 730. */
export const DEDUCTIBLE_CATEGORIES: ReceiptCategory[] = [
  'farmacia', 'visite_mediche', 'veterinario', 'istruzione', 'sport',
]
