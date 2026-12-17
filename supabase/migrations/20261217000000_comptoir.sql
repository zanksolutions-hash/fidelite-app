-- Inscription au comptoir : le commerçant affiche un QR à usage unique (10 minutes), le client
-- s'inscrit sur son téléphone, la tablette voit l'inscription arriver. Un programme à tampons
-- offre le premier tampon à une inscription faite par ce QR (pas par l'affiche).

create table private.counter_tokens (
  token text primary key,
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  used_at timestamptz,
  first_name text,
  existing boolean
);
create index on private.counter_tokens (merchant_id, created_at);

/** Nouveau QR de comptoir (responsable ou employé). Efface les jetons de plus d'un jour. */
create function public.counter_start() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  m public.merchants;
  v_token text := private.token(16);
begin
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not private.writable(me.merchant_id) then return private.fail('READONLY'); end if;
  if not private.hit('counter:' || me.id, 30, 60) then return private.fail('RATE'); end if;
  select * into m from public.merchants where id = me.merchant_id;
  delete from private.counter_tokens where merchant_id = me.merchant_id and created_at < now() - interval '1 day';
  insert into private.counter_tokens (token, merchant_id, created_by) values (v_token, me.merchant_id, me.id);
  return private.done(jsonb_build_object('token', v_token, 'slug', m.slug, 'expiresAt', now() + interval '10 minutes'));
end $$;

/** État d'un QR de comptoir du commerce : en attente, utilisé (prénom) ou expiré. */
create function public.counter_status(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when t.token is null then private.fail('NOT_FOUND')
    else private.done(jsonb_build_object(
      'used', t.used_at is not null, 'expired', t.used_at is null and t.expires_at < now(),
      'firstName', t.first_name, 'existing', t.existing))
  end
  from (select 1) x
  left join private.counter_tokens t on t.token = p_token and t.merchant_id = (private.me()).merchant_id
$$;

/** Chiffres du jour (heure de Bruxelles) pour l'accueil du commerçant. */
create function public.merchant_today() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  v_start timestamptz := date_trunc('day', now() at time zone 'Europe/Brussels') at time zone 'Europe/Brussels';
begin
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'visits', (select count(*) from public.transactions where merchant_id = me.merchant_id and created_at >= v_start and type in ('stamp', 'points') and coalesce(note, '') <> 'Bienvenue'),
    'customers', (select count(*) from public.customers where merchant_id = me.merchant_id and created_at >= v_start),
    'rewards', (select count(*) from public.transactions where merchant_id = me.merchant_id and created_at >= v_start and type = 'reward'));
end $$;

-- Inscription : nouveau paramètre p_counter (QR de comptoir). L'ancienne version est remplacée.
drop function public.signup_customer(text, text, text);

create function public.signup_customer(p_slug text, p_first_name text, p_email text, p_counter text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  m public.merchants;
  prog public.programs;
  v_email text := nullif(lower(trim(p_email)), '');
  v_name text := trim(p_first_name);
  v_card record;
  v_customer uuid;
  v_counter private.counter_tokens;
begin
  select * into m from public.merchants where slug = p_slug and status = 'active';
  if not found then return private.fail('NOT_FOUND'); end if;
  select * into prog from public.programs where merchant_id = m.id;
  if not found then return private.fail('NOT_FOUND'); end if;
  if not private.writable(m.id) then return private.fail('READONLY'); end if;
  if v_name = '' or char_length(v_name) > 40 then return private.fail('FIRST_NAME'); end if;
  if v_email is not null and (char_length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then return private.fail('EMAIL'); end if;

  -- QR de comptoir valable : de ce commerce, pas encore utilisé, pas expiré. Sinon ignoré
  -- (l'inscription se fait quand même, sans tampon offert).
  if p_counter is not null then
    update private.counter_tokens set used_at = now(), first_name = v_name
    where token = p_counter and merchant_id = m.id and used_at is null and expires_at >= now()
    returning * into v_counter;
  end if;

  if v_email is not null then
    select c.apple_auth_token, c.serial into v_card from public.cards c join public.customers cu on cu.id = c.customer_id
    where c.merchant_id = m.id and cu.email = v_email order by c.created_at desc limit 1;
    if found then
      if v_counter.token is not null then update private.counter_tokens set existing = true where token = v_counter.token; end if;
      return private.done(jsonb_build_object('existing', true, 'token', v_card.apple_auth_token, 'merchantName', m.name, 'email', v_email));
    end if;
  end if;

  insert into public.customers (merchant_id, first_name, email, consent_at) values (m.id, v_name, v_email, now())
  returning id into v_customer;
  insert into public.cards (merchant_id, customer_id, serial, apple_auth_token, balance)
  values (m.id, v_customer, private.token(20), private.token(24),
          case when v_counter.token is not null and prog.type = 'stamps' then 1 else 0 end)
  returning id, apple_auth_token, serial, balance into v_card;
  if v_card.balance > 0 then
    insert into public.transactions (merchant_id, card_id, type, delta, balance_after, note, author_id)
    values (m.id, v_card.id, 'stamp', 1, 1, 'Bienvenue', v_counter.created_by);
  end if;
  if v_counter.token is not null then update private.counter_tokens set existing = false where token = v_counter.token; end if;
  return private.done(jsonb_build_object('existing', false, 'token', v_card.apple_auth_token, 'merchantName', m.name, 'email', v_email,
    'welcome', v_card.balance > 0));
end $$;

revoke execute on function public.counter_start(), public.counter_status(text), public.merchant_today(),
  public.signup_customer(text, text, text, text) from public, anon, authenticated;
grant execute on function public.counter_start(), public.counter_status(text), public.merchant_today(),
  public.signup_customer(text, text, text, text) to service_role;
grant execute on function public.counter_start(), public.counter_status(text), public.merchant_today() to authenticated;
