-- Connexion par identifiant prénom.nom (demande du 17/12/2026) ; l'e-mail reste accepté.
-- L'identifiant est tiré du nom du compte, sans accents ; en cas de doublon : lea.dubois2, lea.dubois3…

alter table public.profiles add column username text;

create function private.slug_username(p_name text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(left(trim(both '.-' from regexp_replace(regexp_replace(
    translate(lower(trim(p_name)), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæ', 'aaaaaaceeeeiiiinooooouuuuyyoa'),
    '[^a-z0-9-]+', '.', 'g'), '\.{2,}', '.', 'g')), 60), ''), 'compte')
$$;

create function private.free_username(p_name text, p_self uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  base text := private.slug_username(p_name);
  candidate text := base;
  n int := 1;
begin
  while exists (select 1 from public.profiles where username = candidate and id is distinct from p_self) loop
    n := n + 1;
    candidate := base || n;
  end loop;
  return candidate;
end $$;

create function private.set_username() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.username is null then new.username := private.free_username(new.name, new.id); end if;
  return new;
end $$;

create trigger profiles_username before insert on public.profiles
  for each row execute function private.set_username();

-- Comptes existants, du plus ancien au plus récent.
do $$
declare r record;
begin
  for r in select id, name from public.profiles where username is null order by created_at loop
    update public.profiles set username = private.free_username(r.name, r.id) where id = r.id;
  end loop;
end $$;

alter table public.profiles alter column username set not null;
create unique index profiles_username_key on public.profiles (username);

/**
 * Connexion par identifiant : renvoie l'e-mail du compte seulement si le mot de passe est bon,
 * pour que le navigateur se connecte ensuite normalement (Supabase Auth refait la vérification).
 * Aucune réponse ne dit si l'identifiant existe. Appelée par la fonction public (service_role).
 */
create function public.login_email(p_username text, p_password text) returns text
language sql stable security definer set search_path = '' as $$
  select p.email from public.profiles p join auth.users u on u.id = p.id
  where p.username = lower(trim(p_username))
    and u.encrypted_password is not null
    and u.encrypted_password = extensions.crypt(p_password, u.encrypted_password)
$$;

revoke all on function public.login_email(text, text), private.free_username(text, uuid), private.slug_username(text), private.set_username() from public, anon, authenticated;
grant execute on function public.login_email(text, text) to service_role;

-- Fiche admin : l'identifiant de chaque compte.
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
    'users', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'email', email, 'username', username, 'role', role, 'last_login_at', last_login_at) order by created_at)
                from public.profiles where merchant_id = m.id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(p) order by p.paid_at desc) from (
                select id, amount_cents, paid_at, plan, period_end, note from public.payments where merchant_id = m.id order by paid_at desc limit 24) p), '[]'::jsonb),
    'logs', coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at desc) from (
                select id, action, created_at from public.audit_logs where merchant_id = m.id order by created_at desc limit 20) l), '[]'::jsonb)
  );
end $$;
