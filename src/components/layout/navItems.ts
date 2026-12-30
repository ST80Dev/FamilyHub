export interface NavItem {
  to: string
  label: string
  icon: string
  shortLabel?: string
}

/** Barra in basso su mobile: cinque voci, non di più. */
export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Home', icon: '🏠' },
  { to: '/scadenze', label: 'Scadenze', icon: '📅' },
  { to: '/abbonamenti', label: 'Abbonamenti', icon: '💳', shortLabel: 'Abbon.' },
  { to: '/buoni', label: 'Buoni', icon: '🎁' },
  { to: '/famiglia', label: 'Famiglia', icon: '👨‍👩‍👧' },
]

/** Su mobile si raggiungono dalla Home e dal 📷 in alto. */
export const TOOL_ITEMS: NavItem[] = [
  { to: '/scansiona', label: 'Scansiona', icon: '📷' },
  { to: '/scontrini', label: 'Scontrini e garanzie', icon: '🧾' },
  { to: '/posta', label: 'Posta', icon: '✉️' },
]
