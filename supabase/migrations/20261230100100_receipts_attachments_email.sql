-- Lettura automatica di documenti ed email.
--
-- 1. receipts: scontrini e ricevute (con flag "detraibile" per il 730)
-- 2. attachment_path su receipts / warranties / vouchers / deadlines + bucket
--    privato `documents`
-- 3. email_suggestions: proposte estratte dalla posta, in attesa di conferma
-- 4. ai_usage + consume_ai_quota: tetto giornaliero alle chiamate AI

-- 1. receipts -----------------------------------------------------------------

create type receipt_category as enum (
  'spesa', 'farmacia', 'visite_mediche', 'veterinario', 'istruzione', 'sport',
  'casa', 'elettronica', 'abbigliamento', 'ristorazione', 'trasporti', 'altro'
);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references public.families(id) on delete cascade,
  owner_user_id uuid references auth.users(id) on delete cascade,
  person_id uuid references public.persons(id) on delete set null,
  merchant text not null,
  category receipt_category not null default 'altro',
  purchase_date date not null,
  total numeric(12,2) not null default 0,
  currency text not null default 'EUR',
  tax_deductible boolean not null default false,
  attachment_path text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint receipts_scope_xor
    check ((family_id is not null) <> (owner_user_id is not null))
);
create index receipts_family_idx on public.receipts(family_id, purchase_date);
create index receipts_owner_idx on public.receipts(owner_user_id, purchase_date);
create index receipts_person_idx on public.receipts(person_id);

create trigger receipts_set_updated before update on public.receipts
  for each row execute function public.set_updated_at();

-- Stesso controllo di scope di vouchers/warranties (solo persona).
create trigger receipts_scope_check
  before insert or update on public.receipts
  for each row execute function public.vouchers_check_scope();

alter table public.receipts enable row level security;
create policy "receipts_select" on public.receipts for select to authenticated
  using ((family_id is not null and public.is_family_member(family_id)) or owner_user_id = auth.uid());
create policy "receipts_insert" on public.receipts for insert to authenticated
  with check ((family_id is not null and public.is_family_member(family_id)) or owner_user_id = auth.uid());
create policy "receipts_update" on public.receipts for update to authenticated
  using ((family_id is not null and public.is_family_member(family_id)) or owner_user_id = auth.uid())
  with check ((family_id is not null and public.is_family_member(family_id)) or owner_user_id = auth.uid());
create policy "receipts_delete" on public.receipts for delete to authenticated
  using ((family_id is not null and public.is_family_member(family_id)) or owner_user_id = auth.uid());

-- 2. Allegati -----------------------------------------------------------------
-- I file stanno in `documents/<uid di chi carica>/<uuid>.<ext>`. Il percorso non
-- dipende dallo scope, così promote/demote non devono spostare file: chi vede
-- il record vede anche l'allegato.

-- receipt_image_url non è mai stata usata dalla UI.
alter table public.warranties rename column receipt_image_url to attachment_path;
alter table public.vouchers  add column attachment_path text;
alter table public.deadlines add column attachment_path text;

-- SECURITY INVOKER: le sottoquery passano dalla RLS del chiamante.
create or replace function public.can_read_document(p_path text) returns boolean
language sql stable security invoker
set search_path = public
as $$
  select exists (select 1 from public.receipts   where attachment_path = p_path)
      or exists (select 1 from public.warranties where attachment_path = p_path)
      or exists (select 1 from public.vouchers   where attachment_path = p_path)
      or exists (select 1 from public.deadlines  where attachment_path = p_path);
$$;
revoke all on function public.can_read_document(text) from public, anon;
grant execute on function public.can_read_document(text) to authenticated;

-- Impedisce di "agganciare" al proprio record il file di qualcun altro per
-- ottenerne la lettura.
create or replace function public.check_attachment_owner() returns trigger
language plpgsql security invoker
set search_path = public
as $$
begin
  if new.attachment_path is null or auth.uid() is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.attachment_path is not distinct from old.attachment_path then
    return new;
  end if;
  if split_part(new.attachment_path, '/', 1) <> auth.uid()::text
     and not public.can_read_document(new.attachment_path) then
    raise exception 'Allegato non accessibile';
  end if;
  return new;
end;
$$;

create trigger receipts_attachment_check before insert or update on public.receipts
  for each row execute function public.check_attachment_owner();
create trigger warranties_attachment_check before insert or update on public.warranties
  for each row execute function public.check_attachment_owner();
create trigger vouchers_attachment_check before insert or update on public.vouchers
  for each row execute function public.check_attachment_owner();
create trigger deadlines_attachment_check before insert or update on public.deadlines
  for each row execute function public.check_attachment_owner();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy "documents_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "documents_select" on storage.objects for select to authenticated
  using (bucket_id = 'documents'
         and ((storage.foldername(name))[1] = auth.uid()::text or public.can_read_document(name)));
create policy "documents_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);

-- 3. email_suggestions ---------------------------------------------------------
-- Eccezione voluta alla regola "RLS su is_family_member": la posta è personale.
-- Il nucleo vede solo ciò che l'utente conferma, cioè il record finale.
-- status 'none' = email già analizzata senza nulla di utile (non rianalizzarla).

create table public.email_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  message_id text not null,
  position int not null default 0,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'dismissed', 'none')),
  email_from text,
  email_subject text,
  email_date date,
  payload jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, message_id, position)
);
create index email_suggestions_pending_idx
  on public.email_suggestions(user_id, email_date desc) where status = 'pending';

alter table public.email_suggestions enable row level security;
create policy "email_suggestions_own" on public.email_suggestions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 4. Quota AI -------------------------------------------------------------------
-- La registrazione all'app è aperta: senza un tetto chiunque potrebbe consumare
-- il credito della chiave API. Scritta solo dalla Edge Function (service_role).

create table public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default current_date,
  calls int not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

create or replace function public.consume_ai_quota(
  p_user uuid, p_user_limit int, p_global_limit int
) returns boolean
language plpgsql security definer
set search_path = public
as $$
declare used int;
begin
  if (select coalesce(sum(calls), 0) from public.ai_usage where day = current_date) >= p_global_limit then
    return false;
  end if;
  insert into public.ai_usage as u (user_id, day, calls) values (p_user, current_date, 1)
  on conflict (user_id, day) do update set calls = u.calls + 1 where u.calls < p_user_limit
  returning calls into used;
  return used is not null;
end;
$$;
revoke all on function public.consume_ai_quota(uuid, int, int) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, int, int) to service_role;
