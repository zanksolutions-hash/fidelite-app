-- Fonctions des pages commerçant (tableau de bord, clients, actus) et des Edge Functions
-- (file des mises à jour Wallet). Mêmes conventions que 20261211000100_rpc.sql.

-- ---------------------------------------------------------------- version des cartes

-- cards.updated_at est la version de la carte pour Apple Wallet (web service PassKit) :
-- elle ne change que si ce qui est affiché change (solde, client), ou si on la pose exprès
-- (programme, points de vente ou actu modifiés). Noter l'appareil (platform) ne la change pas.
create function private.touch_card() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.updated_at is distinct from old.updated_at then
    return new;
  elsif new.balance is distinct from old.balance or new.customer_id is distinct from old.customer_id then
    new.updated_at := now();
  end if;
  return new;
end $$;

drop trigger touch on public.cards;
create trigger touch before update on public.cards for each row execute function private.touch_card();

-- ---------------------------------------------------------------- tableau de bord

/** Chiffres du commerce et passages par jour (heure de Bruxelles) sur 13 semaines. */
create function public.merchant_stats(p_inactive_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles := private.me(); m uuid; v jsonb;
begin
  if me.id is null or me.role <> 'owner' then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  m := me.merchant_id;
  select jsonb_build_object(
    'customers', (select count(*) from public.customers where merchant_id = m),
    'apple', (select count(*) from public.cards c where c.merchant_id = m
                and exists (select 1 from public.apple_registrations r where r.card_id = c.id)),
    'google', (select count(*) from public.cards where merchant_id = m and google_object_id is not null),
    'inactive', (select count(*) from public.cards where merchant_id = m
                and coalesce(last_scan_at, created_at) < now() - make_interval(days => p_inactive_days)),
    'rewards', (select count(*) from public.transactions where merchant_id = m and type = 'reward'),
    'rewards30', (select count(*) from public.transactions where merchant_id = m and type = 'reward'
                and created_at >= now() - interval '30 days'),
    'visits30', (select count(*) from public.transactions where merchant_id = m and type in ('stamp', 'points')
                and created_at >= now() - interval '30 days'),
    'locations', (select count(*) from public.locations where merchant_id = m),
    'days', coalesce((
      select jsonb_object_agg(day, n) from (
        select to_char(created_at at time zone 'Europe/Brussels', 'YYYY-MM-DD') as day, count(*) as n
        from public.transactions
        where merchant_id = m and type in ('stamp', 'points') and created_at >= now() - interval '95 days'
        group by 1) d), '{}'::jsonb)
  ) into v;
  return v;
end $$;

-- ---------------------------------------------------------------- clients

/** Une page de clients (50), du plus récent au plus ancien, avec leur carte. */
create function public.list_clients(p_q text default null, p_inactive boolean default false, p_page int default 1,
  p_page_size int default 50, p_inactive_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles := private.me(); q text := nullif(trim(left(coalesce(p_q, ''), 100)), ''); v_total int; v_rows jsonb;
  v_size int := least(greatest(p_page_size, 1), 100000); v_page int := greatest(p_page, 1);
begin
  if me.id is null or me.role <> 'owner' then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  with f as (
    select cu.*, ca.id as card_id, ca.balance, ca.rewards_redeemed, ca.last_scan_at, ca.google_object_id,
      exists (select 1 from public.apple_registrations r where r.card_id = ca.id) as apple
    from public.customers cu
    left join lateral (select * from public.cards c where c.customer_id = cu.id order by c.created_at limit 1) ca on true
    where cu.merchant_id = me.merchant_id
      and (q is null or cu.first_name ilike '%' || replace(replace(q, '%', '\%'), '_', '\_') || '%'
                     or cu.email ilike '%' || replace(replace(q, '%', '\%'), '_', '\_') || '%')
      and (not p_inactive or coalesce(ca.last_scan_at, ca.created_at) < now() - make_interval(days => p_inactive_days))
  )
  select (select count(*) from f),
    coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
      select id, first_name, email, created_at, consent_at, card_id, balance, rewards_redeemed, last_scan_at,
        google_object_id is not null as google, apple
      from f order by created_at desc offset (v_page - 1) * v_size limit v_size) x), '[]'::jsonb)
  into v_total, v_rows;
  return jsonb_build_object('total', v_total, 'page', v_page, 'pages', greatest(1, ceil(v_total::numeric / v_size)::int), 'rows', v_rows);
end $$;

/** Fiche d'un client : sa carte et ses 200 dernières opérations. */
create function public.client_detail(p_customer uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles := private.me(); v jsonb;
begin
  if me.id is null or me.role <> 'owner' then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select jsonb_build_object(
    'customer', to_jsonb(cu) - 'merchant_id',
    'card', (select to_jsonb(ca) - 'apple_auth_token' - 'serial'
               || jsonb_build_object('apple', exists (select 1 from public.apple_registrations r where r.card_id = ca.id))
             from public.cards ca where ca.customer_id = cu.id order by ca.created_at limit 1),
    'transactions', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'type', t.type, 'delta', t.delta, 'balance_after', t.balance_after,
        'note', t.note, 'created_at', t.created_at, 'author', p.name, 'location', l.name) order by t.created_at desc)
      from (select * from public.transactions where card_id in (select id from public.cards where customer_id = cu.id)
            order by created_at desc limit 200) t
      left join public.profiles p on p.id = t.author_id
      left join public.locations l on l.id = t.location_id), '[]'::jsonb)
  ) into v
  from public.customers cu where cu.id = p_customer and cu.merchant_id = me.merchant_id;
  if v is null then return private.fail('NOT_FOUND'); end if;
  return private.done(v);
end $$;

/** Tous les clients (export CSV, journalisé). */
create function public.export_clients() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me public.profiles := private.me();
begin
  if me.id is null or me.role <> 'owner' then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform private.audit(me.merchant_id, 'export.clients', null, null);
  return public.list_clients(null, false, 1, 100000) -> 'rows';
end $$;

/** Opérations des 12 derniers mois (export CSV, journalisé). */
create function public.export_transactions() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me public.profiles := private.me();
begin
  if me.id is null or me.role <> 'owner' then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform private.audit(me.merchant_id, 'export.operations', null, null);
  return coalesce((
    select jsonb_agg(jsonb_build_object('created_at', t.created_at, 'first_name', cu.first_name, 'email', cu.email,
      'type', t.type, 'delta', t.delta, 'balance_after', t.balance_after, 'note', t.note, 'location', l.name, 'author', p.name)
      order by t.created_at)
    from public.transactions t
    join public.cards ca on ca.id = t.card_id
    join public.customers cu on cu.id = ca.customer_id
    left join public.locations l on l.id = t.location_id
    left join public.profiles p on p.id = t.author_id
    where t.merchant_id = me.merchant_id and t.created_at >= now() - interval '365 days'), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------- actus

/** Envois des dernières 24 heures et limite. */
create function public.news_quota() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles := private.me(); v_limit int; v_times timestamptz[];
begin
  if me.id is null or me.role <> 'owner' then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select coalesce((select news_daily_limit from public.programs where merchant_id = me.merchant_id), 0) into v_limit;
  select coalesce(array_agg(sent_at order by sent_at), '{}') into v_times
  from public.news where merchant_id = me.merchant_id and sent_at > now() - interval '24 hours';
  return jsonb_build_object('limit', v_limit, 'used', cardinality(v_times), 'left', greatest(0, v_limit - cardinality(v_times)),
    -- Limite atteinte : le plus ancien envoi des 24 h libère la place.
    'next_at', case when v_limit > 0 and cardinality(v_times) >= v_limit
                    then v_times[cardinality(v_times) - v_limit + 1] + interval '24 hours' end);
end $$;

/** Enregistre une actu si la limite le permet ; les cartes Apple sont à recharger (verso). */
create function public.create_news(p_body text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me public.profiles := private.me(); v_body text := regexp_replace(trim(coalesce(p_body, '')), '\s+', ' ', 'g');
  v_limit int; v_id uuid;
begin
  if me.id is null or me.role <> 'owner' then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not private.writable(me.merchant_id) then return private.fail('READONLY'); end if;
  if char_length(v_body) < 3 or char_length(v_body) > 200 then return private.fail('INVALID'); end if;
  -- Verrou du commerce : deux envois simultanés ne dépassent pas la limite.
  perform 1 from public.merchants where id = me.merchant_id for update;
  select coalesce((select news_daily_limit from public.programs where merchant_id = me.merchant_id), 0) into v_limit;
  if v_limit = 0 then return private.fail('NEWS_OFF'); end if;
  if (select count(*) from public.news where merchant_id = me.merchant_id and sent_at > now() - interval '24 hours') >= v_limit then
    return private.fail('NEWS_LIMIT');
  end if;
  insert into public.news (merchant_id, body, author_id) values (me.merchant_id, v_body, me.id) returning id into v_id;
  update public.cards set updated_at = now() where merchant_id = me.merchant_id;
  perform private.audit(me.merchant_id, 'news.send', 'News', v_id::text);
  return private.done(jsonb_build_object('id', v_id));
end $$;

-- ---------------------------------------------------------------- file des mises à jour Wallet

/**
 * Prend (et retire) les demandes en attente d'un commerce, ou de tous (p_merchant nul).
 * Une demande « tout le commerce » change la version de toutes ses cartes.
 * Réservé aux Edge Functions (service_role).
 */
create function public.wallet_take(p_merchant uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb;
begin
  with q as (
    delete from private.wallet_queue where p_merchant is null or merchant_id = p_merchant
    returning merchant_id, card_id, reward_reached
  ), bump as (
    update public.cards c set updated_at = now()
    where c.merchant_id in (select merchant_id from q where card_id is null)
    returning c.id
  )
  select coalesce(jsonb_agg(jsonb_build_object('merchant_id', m.merchant_id, 'all', m.all_cards,
    'cards', m.cards, 'rewards', m.rewards)), '[]'::jsonb) into v
  from (
    select merchant_id, bool_or(card_id is null) as all_cards,
      coalesce(array_agg(distinct card_id) filter (where card_id is not null), '{}') as cards,
      coalesce(array_agg(distinct card_id) filter (where reward_reached), '{}') as rewards
    from q group by merchant_id
  ) m
  where (select count(*) from bump) >= 0;
  return v;
end $$;

-- ---------------------------------------------------------------- droits

revoke execute on function public.merchant_stats(int), public.list_clients(text, boolean, int, int, int), public.client_detail(uuid),
  public.export_clients(), public.export_transactions(), public.news_quota(), public.create_news(text), public.wallet_take(uuid) from public, anon, authenticated;
grant execute on function public.merchant_stats(int), public.list_clients(text, boolean, int, int, int), public.client_detail(uuid),
  public.export_clients(), public.export_transactions(), public.news_quota(), public.create_news(text) to authenticated;
grant execute on function public.merchant_stats(int), public.list_clients(text, boolean, int, int, int), public.client_detail(uuid),
  public.export_clients(), public.export_transactions(), public.news_quota(), public.create_news(text), public.wallet_take(uuid) to service_role;
revoke execute on function private.touch_card() from public, anon, authenticated;

-- ---------------------------------------------------------------- carte et points de vente

-- Le super-admin configure aussi les points de vente avec le commerçant (assistant).
drop policy locations_insert on public.locations;
drop policy locations_update on public.locations;
drop policy locations_delete on public.locations;
create policy locations_insert on public.locations for insert to authenticated
  with check (((select private.is_owner(merchant_id)) and (select private.writable(merchant_id))) or (select private.is_admin()));
create policy locations_update on public.locations for update to authenticated
  using (((select private.is_owner(merchant_id)) and (select private.writable(merchant_id))) or (select private.is_admin()))
  with check ((select private.is_owner(merchant_id)) or (select private.is_admin()));
create policy locations_delete on public.locations for delete to authenticated
  using (((select private.is_owner(merchant_id)) and (select private.writable(merchant_id))) or (select private.is_admin()));

-- Apple n'utilise que 10 positions par pass : 10 points de vente au plus.
create function private.max_locations() returns trigger language plpgsql set search_path = '' as $$
begin
  perform 1 from public.merchants where id = new.merchant_id for update;
  if (select count(*) from public.locations where merchant_id = new.merchant_id) >= 10 then
    raise exception 'MAX_LOCATIONS' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger max_locations before insert on public.locations for each row execute function private.max_locations();

-- Images redimensionnées dans le navigateur (bannière 1125 × 369 en PNG) : 2 Mo au plus.
update storage.buckets set file_size_limit = 2097152 where id = 'images';

/**
 * Carte, images ou points de vente changés (par le responsable ou le super-admin) :
 * journal, puis toutes les cartes du commerce à mettre à jour dans les Wallets.
 */
create function public.card_changed(p_merchant uuid, p_action text, p_target_id text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not (private.is_admin() or private.is_owner(p_merchant)) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_action not in ('program.update', 'image.update', 'image.delete', 'location.create', 'location.update', 'location.delete') then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  perform private.audit(p_merchant, p_action, case when p_action like 'location.%' then 'Location' else 'LoyaltyProgram' end, p_target_id);
  insert into private.wallet_queue (merchant_id) values (p_merchant);
end $$;
revoke execute on function public.card_changed(uuid, text, text) from public, anon;
grant execute on function public.card_changed(uuid, text, text) to authenticated, service_role;
revoke execute on function private.max_locations() from public, anon, authenticated;

-- ---------------------------------------------------------------- super-admin

/** Accueil de l'admin : chiffres globaux et liste des commerçants avec leurs compteurs. */
create function public.admin_overview() returns jsonb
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
        'subscription', (select to_jsonb(s) from public.subscriptions s where s.merchant_id = m.id)
      ) order by m.created_at desc) from public.merchants m), '[]'::jsonb)
  );
end $$;

/** Fiche d'un commerçant pour l'admin : comptes, abonnement, virements, journal. */
create function public.admin_merchant(p_merchant uuid) returns jsonb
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

revoke all on function public.admin_overview(), public.admin_merchant(uuid) from public, anon;
grant execute on function public.admin_overview(), public.admin_merchant(uuid) to authenticated;

-- Actu distribuée aux téléphones (une seule fois, par la fonction notify).
alter table public.news add column delivered_at timestamptz;
