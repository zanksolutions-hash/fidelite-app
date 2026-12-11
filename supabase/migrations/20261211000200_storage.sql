-- Images des cartes (logo, icône, bannière) dans Supabase Storage, bucket public « images ».
-- Lecture publique : Google Wallet et les pages des clients chargent ces images par leur adresse.
-- Chemin : <merchant_id>/<nom>.png. Écriture : responsable du commerce (abonnement valide) ou
-- super-admin. Les images sont réduites dans le navigateur avant l'envoi (500 Ko au plus ici).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('images', 'images', true, 512000, array['image/png', 'image/jpeg'])
on conflict (id) do nothing;

create function private.can_write_images(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when (storage.foldername(p_name))[1] !~ '^[0-9a-f-]{36}$' then false
    else private.is_admin() or (
      private.is_owner(((storage.foldername(p_name))[1])::uuid) and private.writable(((storage.foldername(p_name))[1])::uuid))
  end
$$;
grant execute on function private.can_write_images(text) to authenticated;

create policy images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and (select private.can_write_images(name)));
create policy images_update on storage.objects for update to authenticated
  using (bucket_id = 'images' and (select private.can_write_images(name)))
  with check (bucket_id = 'images' and (select private.can_write_images(name)));
create policy images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'images' and (select private.can_write_images(name)));
