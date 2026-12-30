/**
 * Messaggio leggibile da un errore qualsiasi. Gli errori di Supabase non sono
 * sempre istanze di `Error`: vanno letti per forma, altrimenti il vero motivo
 * (es. "fuori scope") si perde dietro a un messaggio generico.
 */
export function errorMessage(err: unknown, fallback: string): string {
  const message =
    typeof err === 'object' && err !== null && 'message' in err ? err.message : null
  if (typeof message !== 'string' || !message) return fallback
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return 'Connessione assente o servizio non raggiungibile. Riprova tra poco.'
  }
  if (/invalid login credentials/i.test(message)) return 'Email o password non corretti.'
  if (/invalid invite code/i.test(message)) return "Codice d'invito non valido."
  if (/row-level security/i.test(message)) return 'Non hai i permessi per questa operazione.'
  return message
}
