-- Correzioni di sicurezza e di logica sullo schema esistente.
--
-- 1. family_members: la policy di INSERT consentiva `user_id = auth.uid()` su
--    QUALSIASI family_id e con QUALSIASI ruolo: conoscendo l'uuid di una
--    famiglia ci si poteva autoinserire come owner senza codice d'invito. Quella
--    di UPDATE consentiva a un membro di promuoversi owner da solo.
--    Le membership ora nascono solo dalle funzioni SECURITY DEFINER
--    (trigger add_creator_as_owner, RPC join_family_by_code).
-- 2. promote/demote: i metodi di pagamento venivano spostati DOPO scadenze e
--    abbonamenti, quindi il trigger di scope faceva fallire l'intera RPC se un
--    record aveva un metodo associato.
-- 3. RPC complete_deadline: segna fatta una scadenza e, se ricorrente, crea la
--    successiva nella stessa transazione.

-- 1. family_members -----------------------------------------------------------

drop policy if exists "members_insert_self_or_owner" on public.family_members;
revoke insert, update on public.family_members from anon, authenticated;
grant update (display_name) on public.family_members to authenticated;

-- 2. promote / demote ---------------------------------------------------------
-- I "padri" (metodi di pagamento, persone, veicoli, animali) vanno sempre
-- spostati prima dei record che li riferiscono.

create or replace function public.promote_personal_to_family(
  target_family uuid,
  categories text[] default null
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  result jsonb := '{}'::jsonb;
  n int;
  t text;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  if not public.is_family_member(target_family) then
    raise exception 'Non sei membro di questa famiglia';
  end if;

  foreach t in array array[
    'payment_methods','persons','vehicles','pets','deadlines','subscriptions',
    'warranties','vouchers','home_maintenance','receipts'
  ] loop
    continue when categories is not null and not (t = any(categories));
    execute format(
      'update public.%I set family_id = $1, owner_user_id = null where owner_user_id = $2', t
    ) using target_family, uid;
    get diagnostics n = row_count;
    result := result || jsonb_build_object(t, n);
  end loop;

  return result;
end;
$$;

create or replace function public.demote_family_to_personal(
  target_family uuid
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  member_count int;
  result jsonb := '{}'::jsonb;
  n int;
  t text;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  if not public.is_family_owner(target_family) then
    raise exception 'Solo l''owner può sciogliere la famiglia';
  end if;

  select count(*) into member_count
    from public.family_members where family_id = target_family;
  if member_count > 1 then
    raise exception 'La famiglia ha più membri: rimuovi gli altri prima di scioglierla';
  end if;

  update public.deadlines set assigned_to_member_id = null
   where family_id = target_family and assigned_to_member_id is not null;

  foreach t in array array[
    'payment_methods','persons','vehicles','pets','deadlines','subscriptions',
    'warranties','vouchers','home_maintenance','receipts'
  ] loop
    execute format(
      'update public.%I set owner_user_id = $1, family_id = null where family_id = $2', t
    ) using uid, target_family;
    get diagnostics n = row_count;
    result := result || jsonb_build_object(t, n);
  end loop;

  -- L'unico family_member rimasto è il chiamante: il CASCADE rimuove anche lui.
  delete from public.families where id = target_family;

  return result;
end;
$$;

-- 3. complete_deadline ---------------------------------------------------------
-- SECURITY INVOKER: valgono le policy RLS di deadlines.

create or replace function public.complete_deadline(p_id uuid)
returns public.deadlines
language plpgsql security invoker
set search_path = public
as $$
declare
  cur public.deadlines;
  nxt public.deadlines;
  step int;
  k int := 1;
begin
  select * into cur from public.deadlines where id = p_id for update;
  if not found then
    raise exception 'Scadenza non trovata';
  end if;
  -- Doppio tocco: non generare due volte la scadenza successiva.
  if cur.status = 'done' then
    return cur;
  end if;

  update public.deadlines set status = 'done' where id = p_id returning * into cur;

  step := cur.recurrence_months;
  if not cur.is_recurring or coalesce(step, 0) <= 0 then
    return cur;
  end if;

  -- Sempre a partire dalla data originale: 31/01 → 28/02 → 31/03, senza deriva.
  while (cur.due_date + make_interval(months => step * k))::date < current_date loop
    k := k + 1;
  end loop;

  insert into public.deadlines (
    family_id, owner_user_id, person_id, vehicle_id, pet_id, type, title,
    due_date, reminder_days_before, is_recurring, recurrence_months,
    assigned_to_member_id, notes, amount, amount_is_estimated, currency,
    payment_method_id
  ) values (
    cur.family_id, cur.owner_user_id, cur.person_id, cur.vehicle_id, cur.pet_id,
    cur.type, cur.title, (cur.due_date + make_interval(months => step * k))::date,
    cur.reminder_days_before, true, step, cur.assigned_to_member_id, cur.notes,
    -- L'importo del prossimo giro è per forza una stima.
    cur.amount, cur.amount is not null, cur.currency, cur.payment_method_id
  ) returning * into nxt;

  return nxt;
end;
$$;

revoke all on function public.complete_deadline(uuid) from public, anon;
grant execute on function public.complete_deadline(uuid) to authenticated;
