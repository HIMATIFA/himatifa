-- =============================================================================
-- HIMATIFA — 0400 Storage buckets & policies
-- -----------------------------------------------------------------------------
-- pengurus     : PUBLIC (foto pengurus tampil di website). Tulis: admin saja.
-- sekum-arsip  : PRIVATE (SK, surat, proposal, LPJ). Baca/tulis: sekum & admin,
--                diakses lewat signed URL berumur pendek.
-- ekraf-bukti  : PRIVATE (bukti transfer pembeli). Upload hanya lewat server
--                (service role) setelah verifikasi token pesanan; baca: adminekraf.
-- Batas ukuran & MIME ditegakkan oleh Storage API, bukan hanya di browser.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
    ('pengurus', 'pengurus', true, 3145728, array['image/jpeg', 'image/png', 'image/webp']),
    ('sekum-arsip', 'sekum-arsip', false, 10485760, array['application/pdf']),
    ('ekraf-bukti', 'ekraf-bukti', false, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Hapus policy lama yang menyentuh bucket ini ATAU yang tidak membatasi bucket
-- sama sekali (policy generik seperti `using (true)` berlaku untuk SEMUA bucket).
do $$
declare
    r record;
begin
    for r in
        select p.policyname, coalesce(p.qual, '') as qual, coalesce(p.with_check, '') as with_check
        from pg_catalog.pg_policies p
        where p.schemaname = 'storage' and p.tablename = 'objects'
    loop
        if (r.qual || ' ' || r.with_check) ~ '(pengurus|sekum-arsip|ekraf-bukti)'
           or (r.qual || ' ' || r.with_check) !~ 'bucket_id' then
            raise notice 'Menghapus storage policy lama: %', r.policyname;
            execute format('drop policy %I on storage.objects', r.policyname);
        end if;
    end loop;
end;
$$;

-- pengurus (public bucket: unduhan lewat URL publik tidak butuh policy SELECT)
create policy himatifa_pengurus_admin_select on storage.objects
    for select to authenticated
    using (bucket_id = 'pengurus' and (select private.is_staff('admin')));
create policy himatifa_pengurus_admin_insert on storage.objects
    for insert to authenticated
    with check (bucket_id = 'pengurus' and (select private.is_staff('admin')));
create policy himatifa_pengurus_admin_update on storage.objects
    for update to authenticated
    using (bucket_id = 'pengurus' and (select private.is_staff('admin')))
    with check (bucket_id = 'pengurus' and (select private.is_staff('admin')));
create policy himatifa_pengurus_admin_delete on storage.objects
    for delete to authenticated
    using (bucket_id = 'pengurus' and (select private.is_staff('admin')));

-- sekum-arsip
create policy himatifa_arsip_staff_select on storage.objects
    for select to authenticated
    using (bucket_id = 'sekum-arsip' and (select private.is_staff('sekum')));
create policy himatifa_arsip_staff_insert on storage.objects
    for insert to authenticated
    with check (bucket_id = 'sekum-arsip' and (select private.is_staff('sekum')));
create policy himatifa_arsip_staff_update on storage.objects
    for update to authenticated
    using (bucket_id = 'sekum-arsip' and (select private.is_staff('sekum')))
    with check (bucket_id = 'sekum-arsip' and (select private.is_staff('sekum')));
create policy himatifa_arsip_staff_delete on storage.objects
    for delete to authenticated
    using (bucket_id = 'sekum-arsip' and (select private.is_staff('sekum')));

-- ekraf-bukti (INSERT hanya service role; staf ekraf hanya membaca)
create policy himatifa_bukti_staff_select on storage.objects
    for select to authenticated
    using (bucket_id = 'ekraf-bukti' and (select private.is_staff('adminekraf')));
create policy himatifa_bukti_admin_delete on storage.objects
    for delete to authenticated
    using (bucket_id = 'ekraf-bukti' and (select private.is_staff('admin')));
