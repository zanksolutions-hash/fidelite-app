-- CRM admin (17/12/2026) : tableau de bord, utilisation par commerçant, journal global, notes,
-- suivi des connexions. Aucune donnée de client final (prénom, e-mail) n'en sort : des nombres seulement.

-- Connexions : chaque connexion réussie met à jour last_login_at et passe au journal.
create function public.track_login() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me public.profiles := private.me();
begin
  if me.id is null then return; end if;
  update public.profiles set last_login_at = now() where id = me.id;
  -- Au plus une ligne par compte et par heure.
  if not exists (select 1 from public.audit_logs where actor_id = me.id and action = 'user.login' and created_at > now() - interval '1 hour') then
    perform private.audit(me.merchant_id, 'user.login', 'User', me.id::text, jsonb_build_object('role', me.role));
  end if;
end $$;

-- Notes de suivi de Nicolas sur un commerçant.
create table public.merchant_notes (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index on public.merchant_notes (merchant_id, created_at);
alter table public.merchant_notes enable row level security;
-- Aucune règle : lecture et écriture par les fonctions admin seulement.

create function public.admin_add_note(p_merchant uuid, p_body text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v text := trim(p_body);
begin
  perform private.require_admin();
  if char_length(v) not between 1 and 2000 then return private.fail('NOTE'); end if;
  if not exists (select 1 from public.merchants where id = p_merchant) then return private.fail('NOT_FOUND'); end if;
  insert into public.merchant_notes (merchant_id, author_id, body) values (p_merchant, auth.uid(), v);
  return private.done('{}'::jsonb);
end $$;

create function public.admin_delete_note(p_note uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_admin();
  delete from public.merchant_notes where id = p_note;
  return private.done('{}'::jsonb);
end $$;

-- Utilisation de chaque commerçant (liste, tableau de bord, page Utilisation).
create function private.merchant_usage(m public.merchants) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'name', m.name, 'slug', m.slug, 'status', m.status, 'created_at', m.created_at,
    'subscription', (select to_jsonb(s) from public.subscriptions s where s.merchant_id = m.id),
    'hasProgram', exists (select 1 from public.programs where merchant_id = m.id),
    'customers', (select count(*) from public.customers where merchant_id = m.id),
    'cards', (select count(*) from public.cards where merchant_id = m.id),
    'activeCards', private.active_cards(m.id),
    'installed', (select count(*) from public.cards c where c.merchant_id = m.id and (c.google_object_id is not null
                    or exists (select 1 from public.apple_registrations r where r.card_id = c.id))),
    'newCards30', (select count(*) from public.cards where merchant_id = m.id and created_at > now() - interval '30 days'),
    'scans7', (select count(*) from public.transactions where merchant_id = m.id and type in ('stamp', 'points', 'reward') and created_at > now() - interval '7 days'),
    'scans30', (select count(*) from public.transactions where merchant_id = m.id and type in ('stamp', 'points', 'reward') and created_at > now() - interval '30 days'),
    'rewards30', (select count(*) from public.transactions where merchant_id = m.id and type = 'reward' and created_at > now() - interval '30 days'),
    'news30', (select count(*) from public.news where merchant_id = m.id and sent_at > now() - interval '30 days'),
    'staff', (select count(*) from public.profiles where merchant_id = m.id and role = 'staff'),
    'lastScanAt', (select max(created_at) from public.transactions where merchant_id = m.id and type in ('stamp', 'points', 'reward')),
    'lastLoginAt', (select max(last_login_at) from public.profiles where merchant_id = m.id))
$$;

create function public.admin_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'Europe/Brussels')::date;
begin
  perform private.require_admin();
  return jsonb_build_object(
    'merchants', coalesce((select jsonb_agg(private.merchant_usage(m) order by m.created_at desc) from public.merchants m), '[]'::jsonb),
    -- 30 derniers jours, heure de Bruxelles : passages en caisse et nouvelles cartes.
    'days', (select jsonb_agg(jsonb_build_object(
        'day', d,
        'scans', (select count(*) from public.transactions t where t.type in ('stamp', 'points', 'reward')
                    and (t.created_at at time zone 'Europe/Brussels')::date = d),
        'cards', (select count(*) from public.cards c where (c.created_at at time zone 'Europe/Brussels')::date = d)
      ) order by d) from generate_series(v_today - 29, v_today, interval '1 day') g(d0), lateral (select g.d0::date as d) x),
    'payments30', (select coalesce(sum(amount_cents), 0) from public.payments where paid_at > v_today - 30)
  );
end $$;

-- Détail d'utilisation d'un commerçant : courbe de 30 jours, actus, notes.
create function public.admin_merchant_usage(p_merchant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  m public.merchants;
  v_today date := (now() at time zone 'Europe/Brussels')::date;
begin
  perform private.require_admin();
  select * into m from public.merchants where id = p_merchant;
  if not found then return null; end if;
  return private.merchant_usage(m) || jsonb_build_object(
    'days', (select jsonb_agg(jsonb_build_object(
        'day', d,
        'scans', (select count(*) from public.transactions t where t.merchant_id = m.id and t.type in ('stamp', 'points', 'reward')
                    and (t.created_at at time zone 'Europe/Brussels')::date = d),
        'cards', (select count(*) from public.cards c where c.merchant_id = m.id and (c.created_at at time zone 'Europe/Brussels')::date = d)
      ) order by d) from generate_series(v_today - 29, v_today, interval '1 day') g(d0), lateral (select g.d0::date as d) x),
    'locations', coalesce((select jsonb_agg(jsonb_build_object('name', l.name,
        'scans30', (select count(*) from public.transactions t where t.location_id = l.id and t.type in ('stamp', 'points', 'reward') and t.created_at > now() - interval '30 days'))
        order by l.name) from public.locations l where l.merchant_id = m.id), '[]'::jsonb),
    'news', coalesce((select jsonb_agg(to_jsonb(n) order by n.sent_at desc) from (
        select id, body, sent_at, apple_count, google_count from public.news where merchant_id = m.id order by sent_at desc limit 10) n), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'body', n.body, 'created_at', n.created_at, 'author', p.name) order by n.created_at desc)
        from public.merchant_notes n left join public.profiles p on p.id = n.author_id where n.merchant_id = m.id), '[]'::jsonb)
  );
end $$;

-- Journal global, du plus récent au plus ancien, 50 lignes par page, filtrable par commerce.
create function public.admin_journal(p_merchant uuid default null, p_before timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
    select a.id, a.action, a.created_at, a.merchant_id, a.target_type, a.details,
           coalesce(m.name, a.details ->> 'name') as merchant_name, p.name as actor_name, p.role as actor_role
    from public.audit_logs a
    left join public.merchants m on m.id = a.merchant_id
    left join public.profiles p on p.id = a.actor_id
    where (p_merchant is null or a.merchant_id = p_merchant)
      and (p_before is null or a.created_at < p_before)
    order by a.created_at desc
    limit 50) x), '[]'::jsonb);
end $$;

revoke all on function public.track_login(), public.admin_add_note(uuid, text), public.admin_delete_note(uuid),
  public.admin_dashboard(), public.admin_merchant_usage(uuid), public.admin_journal(uuid, timestamptz) from public, anon;
grant execute on function public.track_login(), public.admin_add_note(uuid, text), public.admin_delete_note(uuid),
  public.admin_dashboard(), public.admin_merchant_usage(uuid), public.admin_journal(uuid, timestamptz) to authenticated;
revoke all on function private.merchant_usage(public.merchants) from public, anon, authenticated;
