-- Test di RLS e RPC. Ogni assert fallito interrompe lo script.
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a','a'), ('00000000-0000-0000-0000-00000000000b','b'),
  ('00000000-0000-0000-0000-00000000000c','c');

create function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000' || u, false) $$;
create function pg_temp.fails(q text) returns boolean language plpgsql as $$
begin execute q; return false; exception when others then return true; end $$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FALLITO: %', msg; end if; raise notice 'ok  %', msg; end $$;

set role authenticated;
select pg_temp.as_user('a');

-- Record personali con metodo di pagamento e allegato, poi promotion
insert into payment_methods(id, owner_user_id, label) values ('10000000-0000-0000-0000-000000000001', auth.uid(), 'Visa');
insert into deadlines(id, owner_user_id, type, due_date, payment_method_id, is_recurring, recurrence_months, amount)
  values ('20000000-0000-0000-0000-000000000001', auth.uid(), 'custom', '2024-01-31', '10000000-0000-0000-0000-000000000001', true, 1, 50);
insert into receipts(owner_user_id, merchant, purchase_date, total, attachment_path)
  values (auth.uid(), 'Farmacia', '2026-12-01', 12.5, '00000000-0000-0000-0000-00000000000a/x.jpg');
insert into storage.objects(bucket_id, name) values ('documents', '00000000-0000-0000-0000-00000000000a/x.jpg');
select id fam, invite_code code from create_family('Rossi') \gset
select pg_temp.ok((promote_personal_to_family(:'fam') ->> 'receipts')::int = 1, 'promote con metodo di pagamento e scontrini');
select pg_temp.ok((select count(*) = 1 from deadlines where family_id = :'fam'), 'scadenza promossa');

-- Estraneo
select pg_temp.as_user('b');
select pg_temp.ok(pg_temp.fails(format('insert into family_members(family_id,user_id,role,display_name) values (%L,auth.uid(),''owner'',''x'')', :'fam')), 'autoinserimento in famiglia altrui negato');
select pg_temp.ok((select count(*) = 0 from receipts), 'estraneo non vede scontrini');
select pg_temp.ok((select count(*) = 0 from storage.objects), 'estraneo non vede allegati');
select pg_temp.ok(pg_temp.fails('insert into receipts(owner_user_id,merchant,purchase_date,attachment_path) values (auth.uid(),''x'',''2026-01-01'',''00000000-0000-0000-0000-00000000000a/x.jpg'')'), 'aggancio di allegato altrui negato');
select pg_temp.ok(pg_temp.fails('insert into storage.objects(bucket_id,name) values (''documents'',''00000000-0000-0000-0000-00000000000a/y.jpg'')'), 'upload in cartella altrui negato');
select pg_temp.ok(pg_temp.fails('select complete_deadline(''20000000-0000-0000-0000-000000000001'')'), 'estraneo non completa scadenze');

-- Membro via codice d'invito
select join_family_by_code(:'code', 'Bea');
select pg_temp.ok((select count(*) = 1 from storage.objects), 'membro vede l''allegato del record condiviso');
select pg_temp.ok(pg_temp.fails('update family_members set role = ''owner'' where user_id = auth.uid()'), 'membro non può promuoversi owner');
update family_members set display_name = 'Beatrice' where user_id = auth.uid();
select pg_temp.ok((select display_name = 'Beatrice' from family_members where user_id = auth.uid()), 'membro cambia il proprio nome');
insert into warranties(family_id, product_name, purchase_date, attachment_path)
  values (:'fam', 'TV', '2026-12-01', '00000000-0000-0000-0000-00000000000a/x.jpg');
select pg_temp.ok(true, 'membro riusa allegato visibile su una garanzia');

-- complete_deadline: mese corto, niente deriva, doppio tocco
select pg_temp.ok((select due_date >= current_date and amount_is_estimated and extract(day from due_date) >= 28
  from complete_deadline('20000000-0000-0000-0000-000000000001')), 'ricorrenza: prossima data futura');
select complete_deadline('20000000-0000-0000-0000-000000000001');
select pg_temp.ok((select count(*) = 2 from deadlines), 'doppio tocco non duplica');

-- email_suggestions private anche dentro la famiglia
insert into email_suggestions(message_id, payload) values ('m1', '{}');
select pg_temp.as_user('a');
select pg_temp.ok((select count(*) = 0 from email_suggestions), 'suggerimenti email invisibili al nucleo');

-- Quota
select pg_temp.ok(pg_temp.fails('select consume_ai_quota(auth.uid(), 99, 99)'), 'quota non richiamabile dal client');
select pg_temp.ok(pg_temp.fails('select * from ai_usage'), 'ai_usage non leggibile');
set role service_role;
select pg_temp.ok(consume_ai_quota('00000000-0000-0000-0000-00000000000a', 2, 3), 'quota 1');
select pg_temp.ok(consume_ai_quota('00000000-0000-0000-0000-00000000000a', 2, 3), 'quota 2');
select pg_temp.ok(not consume_ai_quota('00000000-0000-0000-0000-00000000000a', 2, 3), 'limite utente');
select pg_temp.ok(consume_ai_quota('00000000-0000-0000-0000-00000000000b', 2, 3), 'altro utente');
select pg_temp.ok(not consume_ai_quota('00000000-0000-0000-0000-00000000000c', 2, 3), 'limite globale');

-- demote su famiglia mono-membro con metodo di pagamento
set role authenticated;
select pg_temp.as_user('c');
select id fam2 from create_family('Solo') \gset
insert into payment_methods(id, family_id, label) values ('10000000-0000-0000-0000-000000000009', :'fam2', 'Conto');
insert into subscriptions(family_id, name, payment_method_id) values (:'fam2', 'Netflix', '10000000-0000-0000-0000-000000000009');
select pg_temp.ok((demote_family_to_personal(:'fam2') ->> 'subscriptions')::int = 1, 'demote con metodo di pagamento');
