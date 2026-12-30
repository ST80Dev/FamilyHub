# FamilyHub

PWA React + Supabase per la gestione condivisa di scadenze, abbonamenti,
garanzie, scontrini e buoni di un nucleo familiare italiano. Legge da sola foto,
PDF ed email; l'utente conferma prima di salvare.

## Quick start

```bash
cp .env.example .env   # inserisci VITE_SUPABASE_ANON_KEY
npm install
npm run dev
npm test
```

## Attivare le funzioni nuove

L'ordine conta: il frontend si aspetta già lo schema nuovo.

1. **Database**: applica le due migration `20261230*`.

   ```bash
   npx supabase link --project-ref nsrjhhwtfkcnkwgtffpm
   npx supabase db push --dry-run   # deve elencare solo le due migration 20261230*
   npx supabase db push
   ```

   Se il dry-run elenca anche migration vecchie (erano state applicate via MCP),
   allinea prima lo storico con `npx supabase migration repair`.

2. **Lettura automatica**: crea una chiave su <https://platform.claude.com>,
   imposta lì un limite di spesa mensile, poi:

   ```bash
   npx supabase secrets set ANTHROPIC_API_KEY=...
   npx supabase functions deploy read-documents
   ```

   Senza chiave l'app funziona comunque: si compila a mano.

   | Secret facoltativo | Default | A cosa serve |
   |---|---|---|
   | `ANTHROPIC_MODEL` | `claude-opus-5-6` | modello usato; uno più piccolo costa molto meno |
   | `AI_DAILY_LIMIT_USER` | 60 | letture al giorno per utente |
   | `AI_DAILY_LIMIT_TOTAL` | 200 | letture al giorno in tutto |

3. **Gmail** (Google Cloud Console):
   - abilita la *Gmail API*;
   - schermata di consenso: tipo *Esterno*, stato *Testing*, ambito
     `gmail.readonly`, e i familiari come *utenti di test*;
   - crea un ID client OAuth di tipo *Applicazione web* con URI di
     reindirizzamento `https://family-hub-tan-xi.vercel.app/gmail-callback.html`
     (e `http://localhost:5173/gmail-callback.html` per lo sviluppo);
   - metti l'ID client in `VITE_GOOGLE_CLIENT_ID` su Vercel e rifai il deploy.

   I preview deploy hanno URL variabili, che Google non accetta: Gmail si prova
   in produzione o in locale.

4. **Tipi**: rigenera `src/types/database.ts` (comando in `CLAUDE.md`).

## Documentazione

Vedi [`CLAUDE.md`](./CLAUDE.md) per l'architettura completa: stack, schema
dati, RLS, struttura cartelle, logica delle scadenze italiane e convenzioni
di sviluppo.
