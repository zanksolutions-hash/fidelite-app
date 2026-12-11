-- ZankFidélité sur Supabase : tables, règles d'accès (RLS) et fonctions d'aide.
-- Choix du 11/12/2026 : pages fixes sur GitHub Pages + Supabase (base, Auth, Storage, Edge Functions).
--
-- Sécurité entre commerces : chaque table a la RLS activée. Un compte (table profiles, lié à
-- auth.users) appartient à un seul commerce ; il ne voit que les lignes de ce commerce, et
-- seulement si le commerce est actif. Le super-admin voit tout. Les écritures sensibles
-- (scan, correction de solde, virements) passent par les fonctions de 20261211000100_rpc.sql.
-- Les fonctions d'aide sont dans le schéma « private », qui n'est pas exposé par l'API.

create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

-- ---------------------------------------------------------------- tables

create table public.merchants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  email text not null,
  phone text,
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Un compte de connexion (auth.users) = un profil. super_admin : merchant_id nul.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  name text not null check (char_length(name) between 1 and 80),
  role text not null check (role in ('super_admin', 'owner', 'staff')),
  merchant_id uuid references public.merchants (id) on delete cascade,
  must_change_password boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  check ((role = 'super_admin') = (merchant_id is null))
);
create index on public.profiles (merchant_id);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  address text not null check (char_length(address) <= 200),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  relevant_text text check (char_length(relevant_text) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.locations (merchant_id);

-- Un programme par commerce. Images : chemins dans le bucket « images » (<merchant_id>/…).
create table public.programs (
  merchant_id uuid primary key references public.merchants (id) on delete cascade,
  type text not null default 'stamps' check (type in ('stamps', 'points')),
  name text not null check (char_length(name) between 2 and 40),
  reward_text text not null check (char_length(reward_text) between 2 and 60),
  stamps_required int not null default 10 check (stamps_required between 2 and 30),
  points_per_euro int not null default 1 check (points_per_euro between 1 and 100),
  points_required int not null default 100 check (points_required between 10 and 100000),
  logo_path text,
  icon_path text,
  strip_path text,
  background_color text not null default '#1a1a1a' check (background_color ~ '^#[0-9a-fA-F]{6}$'),
  foreground_color text not null default '#ffffff' check (foreground_color ~ '^#[0-9a-fA-F]{6}$'),
  label_color text not null default '#e8590c' check (label_color ~ '^#[0-9a-fA-F]{6}$'),
  theme text not null default 'classique' check (char_length(theme) <= 30),
  stamp_icon text not null default 'check' check (char_length(stamp_icon) <= 30),
  opening_hours text check (char_length(opening_hours) <= 300),
  phone text check (char_length(phone) <= 30),
  website text check (char_length(website) <= 200),
  terms text check (char_length(terms) <= 600),
  news_daily_limit int not null default 1 check (news_daily_limit between 0 and 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((logo_path is null or logo_path like merchant_id::text || '/%')
     and (icon_path is null or icon_path like merchant_id::text || '/%')
     and (strip_path is null or strip_path like merchant_id::text || '/%'))
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  first_name text not null check (char_length(first_name) between 1 and 40),
  email text check (char_length(email) <= 200),
  consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.customers (merchant_id, created_at);
create index on public.customers (merchant_id, email);

-- serial : dans le QR (montré en caisse). apple_auth_token : jamais montré en caisse, sert
-- de lien privé vers la page de la carte et de jeton du service Apple Wallet.
create table public.cards (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  serial text not null unique,
  apple_auth_token text not null unique,
  balance int not null default 0 check (balance >= 0),
  rewards_redeemed int not null default 0,
  platform text not null default 'none' check (platform in ('none', 'apple', 'google')),
  google_object_id text unique,
  last_scan_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.cards (merchant_id);
create index on public.cards (customer_id);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  card_id uuid not null references public.cards (id) on delete cascade,
  type text not null check (type in ('stamp', 'points', 'reward', 'correction')),
  delta int not null,
  balance_after int not null,
  note text,
  author_id uuid references public.profiles (id) on delete set null,
  location_id uuid references public.locations (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.transactions (merchant_id, created_at);
create index on public.transactions (card_id, created_at);

-- Appareils Apple inscrits pour recevoir les mises à jour d'une carte (service PassKit).
create table public.apple_registrations (
  id uuid primary key default gen_random_uuid(),
  device_library_id text not null,
  push_token text not null,
  card_id uuid not null references public.cards (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (device_library_id, card_id)
);
create index on public.apple_registrations (card_id);
create index on public.apple_registrations (push_token);

create table public.news (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 200),
  author_id uuid references public.profiles (id) on delete set null,
  apple_count int not null default 0,
  google_count int not null default 0,
  sent_at timestamptz not null default now()
);
create index on public.news (merchant_id, sent_at);

-- Abonnement payé par virement (essai 7 jours, puis payé jusqu'au, puis 14 jours de grâce).
create table public.subscriptions (
  merchant_id uuid primary key references public.merchants (id) on delete cascade,
  plan text not null default 'monthly' check (plan in ('monthly', 'yearly')),
  trial_ends_at timestamptz not null,
  paid_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  amount_cents int not null check (amount_cents > 0),
  paid_at date not null,
  plan text not null check (plan in ('monthly', 'yearly')),
  period_end date not null,
  note text check (char_length(note) <= 200),
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index on public.payments (merchant_id, paid_at);

-- Journal : merchant_id passe à nul si le commerce est supprimé, les détails restent.
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid references public.merchants (id) on delete set null,
  actor_id uuid,
  action text not null,
  target_type text,
  target_id text,
  details jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_logs (merchant_id, created_at);

-- Limites de débit (scan, inscription, récupération) et file des mises à jour Wallet.
create table private.rate_hits (
  key text not null,
  window_start timestamptz not null,
  hits int not null default 1,
  primary key (key, window_start)
);

create table private.wallet_queue (
  id bigint generated always as identity primary key,
  merchant_id uuid not null,
  card_id uuid,            -- nul : toutes les cartes du commerce (carte ou points de vente changés)
  reward_reached boolean not null default false,
  created_at timestamptz not null default now()
);
create index on private.wallet_queue (merchant_id);

-- ---------------------------------------------------------------- dates de mise à jour

create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['merchants', 'locations', 'programs', 'customers', 'cards', 'apple_registrations', 'subscriptions'] loop
    execute format('create trigger touch before update on public.%I for each row execute function private.touch()', t);
  end loop;
end $$;

-- Essai de 7 jours à la création du commerce.
create function private.merchant_created() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.subscriptions (merchant_id, trial_ends_at) values (new.id, new.created_at + interval '7 days');
  return new;
end $$;
create trigger merchant_created after insert on public.merchants for each row execute function private.merchant_created();

-- ---------------------------------------------------------------- fonctions d'aide

/** Jeton aléatoire lisible dans une URL et un QR (base64url). */
create function private.token(bytes int default 20) returns text language sql volatile set search_path = '' as $$
  select replace(replace(rtrim(encode(extensions.gen_random_bytes(bytes), 'base64'), '='), '+', '-'), '/', '_')
$$;

create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'super_admin')
$$;

/** Commerce du compte connecté, seulement s'il est actif (nul sinon). */
create function private.my_merchant() returns uuid language sql stable security definer set search_path = '' as $$
  select p.merchant_id from public.profiles p join public.merchants m on m.id = p.merchant_id
  where p.id = auth.uid() and m.status = 'active'
$$;

/** Le compte connecté est responsable de ce commerce (actif). */
create function private.is_owner(m uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.merchants mm on mm.id = p.merchant_id
    where p.id = auth.uid() and p.merchant_id = m and p.role = 'owner' and mm.status = 'active'
  )
$$;

/** Accès complet ou délai de grâce : le commerce peut encore écrire (scan, carte, actu, inscription). */
create function private.writable(m uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select now() < greatest(s.trial_ends_at, coalesce(s.paid_until, s.trial_ends_at)) + interval '14 days'
    from public.subscriptions s join public.merchants mm on mm.id = s.merchant_id
    where s.merchant_id = m and mm.status = 'active'
  ), false)
$$;

/** Compte une tentative ; faux au-delà de « max » par fenêtre de « seconds ». */
create function private.hit(k text, max int, seconds int) returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / seconds) * seconds);
  n int;
begin
  insert into private.rate_hits as r (key, window_start) values (k, w)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into n;
  if random() < 0.01 then delete from private.rate_hits where window_start < now() - interval '1 day'; end if;
  return n <= max;
end $$;

create function private.audit(p_merchant uuid, p_action text, p_target_type text, p_target_id text, p_details jsonb default null)
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.audit_logs (merchant_id, actor_id, action, target_type, target_id, details)
  values (p_merchant, auth.uid(), p_action, p_target_type, p_target_id, p_details)
$$;

revoke all on all functions in schema private from public;
grant execute on function private.is_admin(), private.my_merchant(), private.is_owner(uuid), private.writable(uuid) to anon, authenticated;

-- ---------------------------------------------------------------- droits et règles (RLS)

revoke all on all tables in schema public from anon, authenticated;
revoke all on all tables in schema private from anon, authenticated;
grant all on all tables in schema public to service_role;
grant all on all tables in schema private to service_role;
grant usage, select on all sequences in schema private to service_role;

alter table public.merchants enable row level security;
alter table public.profiles enable row level security;
alter table public.locations enable row level security;
alter table public.programs enable row level security;
alter table public.customers enable row level security;
alter table public.cards enable row level security;
alter table public.transactions enable row level security;
alter table public.apple_registrations enable row level security;
alter table public.news enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;
alter table public.audit_logs enable row level security;

-- Commerces : le super-admin voit et modifie tout ; un compte voit son commerce actif.
grant select, update on public.merchants to authenticated;
create policy merchants_read on public.merchants for select to authenticated
  using (id = (select private.my_merchant()) or (select private.is_admin()));
create policy merchants_admin on public.merchants for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Profils : le sien, ceux de son commerce pour le responsable, tous pour le super-admin.
-- Créés, modifiés et supprimés par la fonction « admin » (clé de service).
grant select on public.profiles to authenticated;
create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_owner(merchant_id)) or (select private.is_admin()));

-- Points de vente : lus par tout le commerce, modifiés par le responsable (abonnement valide).
grant select, insert, update, delete on public.locations to authenticated;
create policy locations_read on public.locations for select to authenticated
  using (merchant_id = (select private.my_merchant()) or (select private.is_admin()));
create policy locations_insert on public.locations for insert to authenticated
  with check ((select private.is_owner(merchant_id)) and (select private.writable(merchant_id)));
create policy locations_update on public.locations for update to authenticated
  using ((select private.is_owner(merchant_id)) and (select private.writable(merchant_id)))
  with check ((select private.is_owner(merchant_id)));
create policy locations_delete on public.locations for delete to authenticated
  using ((select private.is_owner(merchant_id)) and (select private.writable(merchant_id)));

-- Programme : lu par tout le commerce ; responsable (abonnement valide) ou super-admin
-- (assistant de création avec le commerçant).
grant select, insert, update on public.programs to authenticated;
create policy programs_read on public.programs for select to authenticated
  using (merchant_id = (select private.my_merchant()) or (select private.is_admin()));
create policy programs_insert on public.programs for insert to authenticated
  with check (((select private.is_owner(merchant_id)) and (select private.writable(merchant_id))) or (select private.is_admin()));
create policy programs_update on public.programs for update to authenticated
  using (((select private.is_owner(merchant_id)) and (select private.writable(merchant_id))) or (select private.is_admin()))
  with check ((select private.is_owner(merchant_id)) or (select private.is_admin()));

-- Clients, cartes, passages : responsable du commerce et super-admin. Les employés passent
-- uniquement par les fonctions de scan.
grant select on public.customers, public.cards, public.transactions to authenticated;
create policy customers_read on public.customers for select to authenticated
  using ((select private.is_owner(merchant_id)) or (select private.is_admin()));
create policy cards_read on public.cards for select to authenticated
  using ((select private.is_owner(merchant_id)) or (select private.is_admin()));
create policy transactions_read on public.transactions for select to authenticated
  using ((select private.is_owner(merchant_id)) or (select private.is_admin()));

-- Actus : lues par le responsable ; envoyées par la fonction « pro » (clé de service).
grant select on public.news to authenticated;
create policy news_read on public.news for select to authenticated
  using ((select private.is_owner(merchant_id)) or (select private.is_admin()));

-- Abonnement et virements : lus par le responsable, écrits par les fonctions du super-admin.
grant select on public.subscriptions, public.payments to authenticated;
create policy subscriptions_read on public.subscriptions for select to authenticated
  using (merchant_id = (select private.my_merchant()) or (select private.is_admin()));
create policy payments_read on public.payments for select to authenticated
  using ((select private.is_owner(merchant_id)) or (select private.is_admin()));

-- Journal : super-admin seulement.
grant select on public.audit_logs to authenticated;
create policy audit_read on public.audit_logs for select to authenticated using ((select private.is_admin()));

-- apple_registrations : aucune règle, donc aucun accès par l'API (clé de service seulement).
