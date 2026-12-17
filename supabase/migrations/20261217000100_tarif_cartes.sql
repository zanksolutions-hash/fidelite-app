-- Tarif du 17/12/2026 : forfait de 200 cartes actives, puis lots de 100 cartes à 5 € par mois.
-- Carte active : créée ou passée en caisse au cours des 12 derniers mois. Une carte effacée par
-- le client n'existe plus, elle ne compte donc pas. Le calcul du montant est dans _shared/billing.ts.

create function private.active_cards(p_merchant uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.cards
  where merchant_id = p_merchant
    and greatest(created_at, coalesce(last_scan_at, created_at)) >= now() - interval '12 months'
$$;
revoke all on function private.active_cards(uuid) from public, anon, authenticated;

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'active', (select count(*) from public.merchants where status = 'active'),
    'installed', (select count(*) from public.cards c where c.google_object_id is not null
                    or exists (select 1 from public.apple_registrations r where r.card_id = c.id)),
    'scansToday', (select count(*) from public.transactions where type in ('stamp', 'points', 'reward')
                    and created_at >= (date_trunc('day', now() at time zone 'Europe/Brussels') at time zone 'Europe/Brussels')),
    'merchants', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.name, 'slug', m.slug, 'status', m.status, 'created_at', m.created_at,
        'customers', (select count(*) from public.customers where merchant_id = m.id),
        'cards', (select count(*) from public.cards where merchant_id = m.id),
        'activeCards', private.active_cards(m.id),
        'subscription', (select to_jsonb(s) from public.subscriptions s where s.merchant_id = m.id)
      ) order by m.created_at desc) from public.merchants m), '[]'::jsonb)
  );
end $$;

create or replace function public.admin_merchant(p_merchant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.merchants;
begin
  perform private.require_admin();
  select * into m from public.merchants where id = p_merchant;
  if not found then return null; end if;
  return to_jsonb(m) || jsonb_build_object(
    'has_program', exists (select 1 from public.programs where merchant_id = m.id),
    'customers', (select count(*) from public.customers where merchant_id = m.id),
    'cards', (select count(*) from public.cards where merchant_id = m.id),
    'activeCards', private.active_cards(m.id),
    'locations', (select count(*) from public.locations where merchant_id = m.id),
    'subscription', (select to_jsonb(s) from public.subscriptions s where s.merchant_id = m.id),
    'users', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'email', email, 'role', role, 'last_login_at', last_login_at) order by created_at)
                from public.profiles where merchant_id = m.id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(p) order by p.paid_at desc) from (
                select id, amount_cents, paid_at, plan, period_end, note from public.payments where merchant_id = m.id order by paid_at desc limit 24) p), '[]'::jsonb),
    'logs', coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at desc) from (
                select id, action, created_at from public.audit_logs where merchant_id = m.id order by created_at desc limit 20) l), '[]'::jsonb)
  );
end $$;

-- Le commerçant voit aussi ses cartes actives (accueil, rubrique « aujourd'hui »).
create or replace function public.merchant_today() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  v_start timestamptz := date_trunc('day', now() at time zone 'Europe/Brussels') at time zone 'Europe/Brussels';
begin
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'visits', (select count(*) from public.transactions where merchant_id = me.merchant_id and created_at >= v_start and type in ('stamp', 'points') and coalesce(note, '') <> 'Bienvenue'),
    'customers', (select count(*) from public.customers where merchant_id = me.merchant_id and created_at >= v_start),
    'rewards', (select count(*) from public.transactions where merchant_id = me.merchant_id and created_at >= v_start and type = 'reward'),
    'activeCards', private.active_cards(me.merchant_id));
end $$;
