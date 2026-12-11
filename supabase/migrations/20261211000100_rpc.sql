-- Fonctions appelées par l'appli (supabase.rpc) ou par les Edge Functions (clé de service).
-- Toutes en « security definer » : elles vérifient elles-mêmes le compte connecté (auth.uid()),
-- son rôle, son commerce et l'abonnement. Réponse { ok, code, data } pour les erreurs métier.

create function private.fail(code text) returns jsonb language sql immutable as $$
  select jsonb_build_object('ok', false, 'code', code)
$$;

create function private.done(data jsonb) returns jsonb language sql immutable as $$
  select jsonb_build_object('ok', true, 'data', data)
$$;

/** Seuil de récompense du programme. */
create function private.threshold(p public.programs) returns int language sql immutable as $$
  select case when p.type = 'stamps' then p.stamps_required else p.points_required end
$$;

/** Compte connecté rattaché à un commerce actif (responsable ou employé). */
create function private.me() returns public.profiles language sql stable security definer set search_path = '' as $$
  select p.* from public.profiles p join public.merchants m on m.id = p.merchant_id
  where p.id = auth.uid() and m.status = 'active' and p.role in ('owner', 'staff')
$$;

-- ---------------------------------------------------------------- scan

create function public.scan_lookup(p_serial text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  prog public.programs;
  c record;
  th int;
begin
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_serial is null or p_serial !~ '^[A-Za-z0-9_-]{16,64}$' then return private.fail('NOT_FOUND'); end if;
  select ca.*, cu.first_name into c from public.cards ca join public.customers cu on cu.id = ca.customer_id
  where ca.serial = p_serial and ca.merchant_id = me.merchant_id;
  if not found then return private.fail('NOT_FOUND'); end if;
  select * into prog from public.programs where merchant_id = me.merchant_id;
  if not found then return private.fail('NO_PROGRAM'); end if;
  th := private.threshold(prog);
  return private.done(jsonb_build_object(
    'serial', c.serial,
    'firstName', c.first_name,
    'balance', c.balance,
    'threshold', th,
    'rewardsRedeemed', c.rewards_redeemed,
    'rewardReady', c.balance >= th,
    'recentSeconds', case when c.last_scan_at > now() - interval '10 seconds'
      then greatest(1, ceil(extract(epoch from now() - c.last_scan_at)))::int end,
    'program', jsonb_build_object('type', prog.type, 'rewardText', prog.reward_text, 'pointsPerEuro', prog.points_per_euro),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('type', t.type, 'delta', t.delta, 'at', t.created_at) order by t.created_at desc)
      from (select * from public.transactions where card_id = c.id order by created_at desc limit 3) t
    ), '[]'::jsonb)
  ));
end $$;

/**
 * Passage en caisse. p_action : 'stamp' (+1 tampon), 'points' (montant p_euros), 'reward'.
 * Une seule mise à jour conditionnelle du solde : Postgres revérifie les conditions si deux
 * employés scannent la même carte en même temps, donc jamais de double ajout.
 */
create function public.scan_apply(p_serial text, p_action text, p_euros numeric default null, p_location uuid default null, p_confirm boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  prog public.programs;
  th int;
  d int;
  v_note text;
  v_loc uuid;
  v_card record;
  v_last timestamptz;
begin
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not private.writable(me.merchant_id) then return private.fail('READONLY'); end if;
  if not private.hit('scan:' || me.id, 60, 60) then return private.fail('RATE'); end if;
  if p_serial is null or p_serial !~ '^[A-Za-z0-9_-]{16,64}$' then return private.fail('NOT_FOUND'); end if;
  select * into prog from public.programs where merchant_id = me.merchant_id;
  if not found then return private.fail('NO_PROGRAM'); end if;
  th := private.threshold(prog);

  if p_action = 'stamp' then
    if prog.type <> 'stamps' then return private.fail('WRONG_TYPE'); end if;
    d := 1;
  elsif p_action = 'points' then
    if prog.type <> 'points' then return private.fail('WRONG_TYPE'); end if;
    if p_euros is null or p_euros <= 0 or p_euros > 10000 then return private.fail('INVALID_AMOUNT'); end if;
    d := floor(round(p_euros * 100) * prog.points_per_euro / 100);
    if d < 1 then return private.fail('INVALID_AMOUNT'); end if;
    v_note := replace(to_char(p_euros, 'FM999990.00'), '.', ',') || ' €';
  elsif p_action = 'reward' then
    d := -th;
  else
    return private.fail('WRONG_TYPE');
  end if;

  -- Le point de vente doit appartenir au commerce (sinon ignoré).
  select id into v_loc from public.locations where id = p_location and merchant_id = me.merchant_id;

  update public.cards set
    balance = balance + d,
    last_scan_at = now(),
    rewards_redeemed = rewards_redeemed + case when p_action = 'reward' then 1 else 0 end
  where serial = p_serial and merchant_id = me.merchant_id
    and (p_action <> 'stamp' or balance < th)
    and (p_action <> 'reward' or balance >= th)
    and (p_confirm or last_scan_at is null or last_scan_at <= now() - interval '10 seconds')
  returning id, balance into v_card;

  if not found then
    select last_scan_at into v_last from public.cards where serial = p_serial and merchant_id = me.merchant_id;
    if not found then return private.fail('NOT_FOUND'); end if;
    if not p_confirm and v_last > now() - interval '10 seconds' then return private.fail('DUPLICATE'); end if;
    return private.fail(case when p_action = 'reward' then 'NOT_ENOUGH' else 'FULL' end);
  end if;

  insert into public.transactions (merchant_id, card_id, type, delta, balance_after, note, author_id, location_id)
  values (me.merchant_id, v_card.id, p_action, d, v_card.balance, v_note, me.id, v_loc);

  -- Mise à jour des Wallets (Apple, Google) par la fonction « pro » ; notification à la récompense.
  insert into private.wallet_queue (merchant_id, card_id, reward_reached)
  values (me.merchant_id, v_card.id, d > 0 and v_card.balance >= th and v_card.balance - d < th);

  return private.done(jsonb_build_object(
    'cardId', v_card.id, 'delta', d, 'balance', v_card.balance, 'threshold', th,
    'rewardReady', v_card.balance >= th, 'rewardText', prog.reward_text));
end $$;

-- ---------------------------------------------------------------- clients (responsable)

/** Corrige le solde d'une carte (nouvelle valeur) avec motif obligatoire. */
create function public.correct_balance(p_card uuid, p_balance int, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me public.profiles := private.me();
  prog public.programs;
  v_max int;
  v_old int;
begin
  if me.id is null or me.role <> 'owner' then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not private.writable(me.merchant_id) then return private.fail('READONLY'); end if;
  if p_note is null or char_length(trim(p_note)) < 3 or char_length(p_note) > 200 then return private.fail('NOTE'); end if;
  select * into prog from public.programs where merchant_id = me.merchant_id;
  if not found then return private.fail('NO_PROGRAM'); end if;
  v_max := case when prog.type = 'stamps' then prog.stamps_required else 1000000 end;
  if p_balance is null or p_balance < 0 or p_balance > v_max then return private.fail('RANGE'); end if;

  select balance into v_old from public.cards where id = p_card and merchant_id = me.merchant_id for update;
  if not found then return private.fail('NOT_FOUND'); end if;
  if v_old = p_balance then return private.fail('SAME'); end if;

  update public.cards set balance = p_balance where id = p_card;
  insert into public.transactions (merchant_id, card_id, type, delta, balance_after, note, author_id)
  values (me.merchant_id, p_card, 'correction', p_balance - v_old, p_balance, trim(p_note), me.id);
  perform private.audit(me.merchant_id, 'card.correct', 'Card', p_card::text,
    jsonb_build_object('from', v_old, 'to', p_balance, 'note', trim(p_note)));
  insert into private.wallet_queue (merchant_id, card_id) values (me.merchant_id, p_card);
  return private.done(jsonb_build_object('balance', p_balance));
end $$;

/** Programme ou points de vente changés : toutes les cartes du commerce se mettent à jour. */
create function public.queue_merchant_refresh() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me public.profiles := private.me();
begin
  if me.id is null or me.role <> 'owner' then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  insert into private.wallet_queue (merchant_id) values (me.merchant_id);
end $$;

/** Le compte connecté a choisi son mot de passe (après supabase.auth.updateUser). */
create function public.password_changed() returns void
language sql volatile security definer set search_path = '' as $$
  update public.profiles set must_change_password = false, last_login_at = now() where id = auth.uid()
$$;

-- ---------------------------------------------------------------- super-admin

create function private.require_admin() returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
end $$;

create function public.set_merchant_status(p_merchant uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_status not in ('active', 'suspended') then raise exception 'BAD_STATUS'; end if;
  update public.merchants set status = p_status where id = p_merchant;
  if not found then raise exception 'NOT_FOUND'; end if;
  perform private.audit(p_merchant, case when p_status = 'suspended' then 'merchant.suspend' else 'merchant.reactivate' end, 'Merchant', p_merchant::text);
end $$;

/**
 * Virement reçu : prolonge l'accès. Sans p_period_end, la fin actuelle (ou le jour du virement
 * si le commerce était en lecture seule) + 1 ou 12 mois (31 janvier + 1 mois = fin février).
 */
create function public.record_payment(p_merchant uuid, p_amount_cents int, p_paid_at date, p_plan text, p_period_end date default null, p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.subscriptions;
  v_end timestamptz;
  v_from timestamptz;
  v_period date;
  v_id uuid;
begin
  perform private.require_admin();
  if p_plan not in ('monthly', 'yearly') then return private.fail('PLAN'); end if;
  if p_amount_cents is null or p_amount_cents <= 0 or p_amount_cents > 10000000 then return private.fail('AMOUNT'); end if;
  if p_paid_at is null then return private.fail('DATE'); end if;
  select * into s from public.subscriptions where merchant_id = p_merchant for update;
  if not found then return private.fail('NOT_FOUND'); end if;
  v_end := greatest(s.trial_ends_at, coalesce(s.paid_until, s.trial_ends_at));
  v_from := case when now() >= v_end + interval '14 days' then p_paid_at::timestamp at time zone 'UTC' else v_end end;
  v_period := coalesce(p_period_end,
    ((v_from at time zone 'UTC') + case when p_plan = 'yearly' then interval '12 months' else interval '1 month' end)::date);
  if v_period <= p_paid_at then return private.fail('PERIOD'); end if;

  insert into public.payments (merchant_id, amount_cents, paid_at, plan, period_end, note, actor_id)
  values (p_merchant, p_amount_cents, p_paid_at, p_plan, v_period, nullif(trim(p_note), ''), auth.uid())
  returning id into v_id;
  update public.subscriptions set plan = p_plan, paid_until = v_period::timestamp at time zone 'UTC' where merchant_id = p_merchant;
  perform private.audit(p_merchant, 'billing.payment', 'Payment', v_id::text,
    jsonb_build_object('amountCents', p_amount_cents, 'plan', p_plan, 'periodEnd', v_period));
  return private.done(jsonb_build_object('id', v_id, 'periodEnd', v_period));
end $$;

/** Correction directe des dates (geste commercial, erreur de saisie), journalisée. */
create function public.set_billing_dates(p_merchant uuid, p_trial_ends_at date, p_paid_until date) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_trial_ends_at is null then raise exception 'DATE'; end if;
  update public.subscriptions set
    trial_ends_at = p_trial_ends_at::timestamp at time zone 'UTC',
    paid_until = p_paid_until::timestamp at time zone 'UTC'
  where merchant_id = p_merchant;
  if not found then raise exception 'NOT_FOUND'; end if;
  perform private.audit(p_merchant, 'billing.dates', 'Subscription', p_merchant::text,
    jsonb_build_object('trialEndsAt', p_trial_ends_at, 'paidUntil', p_paid_until));
end $$;

-- ---------------------------------------------------------------- pages publiques (anonymes)

/** Page d'inscription /c/?s=<slug> : seulement ce qui s'affiche publiquement. */
create function public.public_program(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'merchant', jsonb_build_object('id', m.id, 'name', m.name, 'slug', m.slug),
    'open', private.writable(m.id) and p.merchant_id is not null,
    'program', case when p.merchant_id is null then null else jsonb_build_object(
      'type', p.type, 'name', p.name, 'rewardText', p.reward_text, 'stampsRequired', p.stamps_required,
      'pointsPerEuro', p.points_per_euro, 'pointsRequired', p.points_required,
      'logoPath', p.logo_path, 'iconPath', p.icon_path, 'stripPath', p.strip_path,
      'backgroundColor', p.background_color, 'foregroundColor', p.foreground_color, 'labelColor', p.label_color,
      'theme', p.theme, 'stampIcon', p.stamp_icon, 'terms', p.terms) end)
  from public.merchants m left join public.programs p on p.merchant_id = m.id
  where m.slug = p_slug and m.status = 'active'
$$;

/** Page privée de la carte (lien avec apple_auth_token). */
create function public.card_by_token(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'serial', c.serial, 'balance', c.balance, 'rewardsRedeemed', c.rewards_redeemed, 'platform', c.platform,
    'firstName', cu.first_name, 'email', cu.email,
    'merchant', jsonb_build_object('id', m.id, 'name', m.name, 'slug', m.slug),
    -- Version de la bande (même calcul que la fonction wallet) et actu de moins de 30 jours.
    'version', floor(extract(epoch from p.updated_at) * 1000)::bigint,
    'news', (select jsonb_build_object('body', n.body, 'sentAt', n.sent_at) from public.news n
             where n.merchant_id = m.id and n.sent_at > now() - interval '30 days' order by n.sent_at desc limit 1),
    'program', case when p.merchant_id is null then null else jsonb_build_object(
      'type', p.type, 'name', p.name, 'rewardText', p.reward_text, 'stampsRequired', p.stamps_required,
      'pointsRequired', p.points_required, 'logoPath', p.logo_path, 'iconPath', p.icon_path, 'stripPath', p.strip_path,
      'backgroundColor', p.background_color, 'foregroundColor', p.foreground_color, 'labelColor', p.label_color,
      'theme', p.theme, 'stampIcon', p.stamp_icon, 'openingHours', p.opening_hours, 'phone', p.phone,
      'website', p.website, 'terms', p.terms) end)
  from public.cards c
  join public.customers cu on cu.id = c.customer_id
  join public.merchants m on m.id = c.merchant_id
  left join public.programs p on p.merchant_id = c.merchant_id
  where p_token ~ '^[A-Za-z0-9_-]{20,64}$' and c.apple_auth_token = p_token and m.status = 'active'
$$;

/** Droit à l'effacement : supprime le client, ses cartes et leur historique. */
create function public.delete_card_data(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v record;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{20,64}$' then return private.fail('NOT_FOUND'); end if;
  select c.id, c.customer_id, c.merchant_id, c.google_object_id into v from public.cards c where c.apple_auth_token = p_token;
  if not found then return private.fail('NOT_FOUND'); end if;
  delete from public.customers where id = v.customer_id;
  return private.done(jsonb_build_object('merchantId', v.merchant_id, 'cardId', v.id, 'googleObjectId', v.google_object_id));
end $$;

/**
 * Inscription d'un client (appelée par la fonction « public », clé de service, qui envoie
 * l'e-mail). Si l'e-mail est déjà inscrit chez ce commerce : pas de nouvelle carte, on renvoie
 * l'existante (envoyée par e-mail, jamais affichée).
 */
create function public.signup_customer(p_slug text, p_first_name text, p_email text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  m public.merchants;
  v_email text := nullif(lower(trim(p_email)), '');
  v_name text := trim(p_first_name);
  v_card record;
  v_customer uuid;
begin
  select * into m from public.merchants where slug = p_slug and status = 'active';
  if not found or not exists (select 1 from public.programs where merchant_id = m.id) then return private.fail('NOT_FOUND'); end if;
  if not private.writable(m.id) then return private.fail('READONLY'); end if;
  if v_name = '' or char_length(v_name) > 40 then return private.fail('FIRST_NAME'); end if;
  if v_email is not null and (char_length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then return private.fail('EMAIL'); end if;
  if v_email is not null then
    select c.apple_auth_token, c.serial into v_card from public.cards c join public.customers cu on cu.id = c.customer_id
    where c.merchant_id = m.id and cu.email = v_email order by c.created_at desc limit 1;
    if found then
      return private.done(jsonb_build_object('existing', true, 'token', v_card.apple_auth_token, 'merchantName', m.name, 'email', v_email));
    end if;
  end if;
  insert into public.customers (merchant_id, first_name, email, consent_at) values (m.id, v_name, v_email, now())
  returning id into v_customer;
  insert into public.cards (merchant_id, customer_id, serial, apple_auth_token)
  values (m.id, v_customer, private.token(20), private.token(24))
  returning apple_auth_token, serial into v_card;
  return private.done(jsonb_build_object('existing', false, 'token', v_card.apple_auth_token, 'merchantName', m.name, 'email', v_email));
end $$;

/** Cartes d'un e-mail chez un commerce (récupération ; la fonction « public » les envoie par e-mail). */
create function public.cards_for_email(p_slug text, p_email text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('merchantName', m.name, 'tokens', coalesce((
    select jsonb_agg(t.apple_auth_token) from (
      select c.apple_auth_token from public.cards c join public.customers cu on cu.id = c.customer_id
      where c.merchant_id = m.id and cu.email = lower(trim(p_email)) order by c.created_at desc limit 3) t), '[]'::jsonb))
  from public.merchants m where m.slug = p_slug and m.status = 'active'
$$;

/** Limite de débit pour les Edge Functions (inscription, récupération) : clé de service seulement. */
create function public.rate_hit(p_key text, p_max int, p_seconds int) returns boolean
language sql volatile security definer set search_path = '' as $$
  select private.hit(p_key, p_max, p_seconds)
$$;

-- ---------------------------------------------------------------- droits d'exécution

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
grant execute on function
  public.scan_lookup(text), public.scan_apply(text, text, numeric, uuid, boolean),
  public.correct_balance(uuid, int, text), public.queue_merchant_refresh(), public.password_changed(),
  public.set_merchant_status(uuid, text), public.record_payment(uuid, int, date, text, date, text),
  public.set_billing_dates(uuid, date, date)
to authenticated;
grant execute on function public.public_program(text), public.card_by_token(text) to anon, authenticated;
grant execute on all functions in schema private to service_role;
