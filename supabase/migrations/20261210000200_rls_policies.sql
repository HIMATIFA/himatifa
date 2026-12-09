-- =============================================================================
-- HIMATIFA — 0200 Row Level Security & least-privilege grants
-- -----------------------------------------------------------------------------
-- Prinsip:
--  1. DENY BY DEFAULT: semua hak `anon`/`authenticated` dicabut, lalu hanya yang
--     dibutuhkan diberikan kembali (termasuk hak per-kolom).
--  2. Semua policy lama pada tabel yang dikelola DIHAPUS lalu dibuat ulang,
--     sehingga tidak ada policy permisif lama yang tertinggal (policy bersifat OR).
--  3. Akses staf ditentukan `profiles.role` + kebijakan MFA (private.is_staff).
--  4. Tulis-publik (checkout, aspirasi, presensi, kontak) TIDAK lagi langsung ke
--     tabel: lewat server Next.js (validasi + rate limit) yang memanggil fungsi
--     database dengan service role.
-- =============================================================================

-- Helper: GRANT per kolom hanya untuk kolom yang benar-benar ada (skema production
-- direkonstruksi, jadi jangan gagal bila ada kolom opsional yang tidak ada).
create or replace function private.grant_existing_columns(
    p_table regclass,
    p_privilege text,
    p_role text,
    p_columns text[]
) returns void
language plpgsql
set search_path = ''
as $$
declare
    v_cols text;
begin
    select string_agg(format('%I', a.attname), ', ' order by a.attnum)
    into v_cols
    from pg_catalog.pg_attribute a
    where a.attrelid = p_table
      and a.attnum > 0
      and not a.attisdropped
      and a.attname = any (p_columns);

    if v_cols is null then
        raise exception 'grant_existing_columns: tidak ada kolom yang cocok pada %', p_table;
    end if;
    execute format('grant %s (%s) on %s to %I', p_privilege, v_cols, p_table, p_role);
end;
$$;
revoke all on function private.grant_existing_columns(regclass, text, text, text[]) from public;

-- -----------------------------------------------------------------------------
-- 1. Reset: hapus semua policy lama, aktifkan RLS, cabut semua hak role API
-- -----------------------------------------------------------------------------
do $$
declare
    v_tables constant text[] := array[
        'profiles', 'berita', 'agenda', 'events', 'bph_members', 'aspirasi',
        'page_views', 'site_settings', 'kas_transactions', 'lpj_submissions',
        'notulensi_rapat', 'surat_archives', 'presensi_sessions', 'presensi_entries',
        'ekraf_products', 'ekraf_orders', 'contact_messages'
    ];
    v_table text;
    r record;
begin
    for r in
        select p.schemaname, p.tablename, p.policyname
        from pg_catalog.pg_policies p
        where p.schemaname = 'public' and p.tablename = any (v_tables)
    loop
        execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    end loop;

    foreach v_table in array v_tables loop
        execute format('alter table public.%I enable row level security', v_table);
        execute format('revoke all on table public.%I from public, anon, authenticated', v_table);
        -- service_role tetap punya akses penuh (dipakai server, bypass RLS)
        execute format('grant all on table public.%I to service_role', v_table);
    end loop;
end;
$$;

-- Tabel baru di schema public tidak lagi otomatis terbuka untuk anon/authenticated:
-- developer wajib menulis GRANT + RLS secara eksplisit (secure by default).
do $$
begin
    alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
    alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
exception when others then
    raise notice 'Default privileges tidak diubah: %', sqlerrm;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. profiles — user hanya membaca profilnya sendiri; admin membaca semua.
--    Tidak ada INSERT/UPDATE/DELETE via API: role hanya diubah lewat SQL/admin.
-- -----------------------------------------------------------------------------
grant select on public.profiles to authenticated;
create policy profiles_select_self_or_admin on public.profiles
    for select to authenticated
    using (id = (select auth.uid()) or (select private.is_staff('admin')));

-- -----------------------------------------------------------------------------
-- 3. Konten publik
-- -----------------------------------------------------------------------------
-- berita: publik hanya yang Published
select private.grant_existing_columns('public.berita', 'select', 'anon', array[
    'id', 'title', 'slug', 'category', 'author', 'status', 'image', 'link',
    'excerpt', 'content', 'views', 'published_at', 'created_at'
]);
create policy berita_public_read on public.berita
    for select to anon
    using (status = 'Published');

grant select, insert, update, delete on public.berita to authenticated;
create policy berita_admin_select on public.berita for select to authenticated using ((select private.is_staff('admin')));
create policy berita_admin_insert on public.berita for insert to authenticated with check ((select private.is_staff('admin')));
create policy berita_admin_update on public.berita for update to authenticated using ((select private.is_staff('admin'))) with check ((select private.is_staff('admin')));
create policy berita_admin_delete on public.berita for delete to authenticated using ((select private.is_staff('admin')));

-- agenda: publik selain Draft
grant select on public.agenda to anon;
create policy agenda_public_read on public.agenda
    for select to anon
    using (status is distinct from 'Draft');

grant select, insert, update, delete on public.agenda to authenticated;
create policy agenda_admin_select on public.agenda for select to authenticated using ((select private.is_staff('admin')));
create policy agenda_admin_insert on public.agenda for insert to authenticated with check ((select private.is_staff('admin')));
create policy agenda_admin_update on public.agenda for update to authenticated using ((select private.is_staff('admin'))) with check ((select private.is_staff('admin')));
create policy agenda_admin_delete on public.agenda for delete to authenticated using ((select private.is_staff('admin')));

-- events: internal admin
grant select, insert, update, delete on public.events to authenticated;
create policy events_admin_all on public.events for all to authenticated
    using ((select private.is_staff('admin'))) with check ((select private.is_staff('admin')));

-- bph_members: publik tanpa NIM, hanya pengurus non-demisioner
select private.grant_existing_columns('public.bph_members', 'select', 'anon', array[
    'id', 'name', 'angkatan', 'role', 'division', 'period', 'status', 'image', 'created_at'
]);
create policy bph_members_public_read on public.bph_members
    for select to anon
    using (status is distinct from 'Demisioner');

grant select, insert, update, delete on public.bph_members to authenticated;
create policy bph_members_admin_select on public.bph_members for select to authenticated using ((select private.is_staff('admin')));
create policy bph_members_admin_insert on public.bph_members for insert to authenticated with check ((select private.is_staff('admin')));
create policy bph_members_admin_update on public.bph_members for update to authenticated using ((select private.is_staff('admin'))) with check ((select private.is_staff('admin')));
create policy bph_members_admin_delete on public.bph_members for delete to authenticated using ((select private.is_staff('admin')));

-- site_settings: publik hanya baris konfigurasi maintenance
select private.grant_existing_columns('public.site_settings', 'select', 'anon', array['key', 'value', 'updated_at']);
create policy site_settings_public_maintenance on public.site_settings
    for select to anon
    using (key = 'maintenance_config');

grant select, insert, update, delete on public.site_settings to authenticated;
create policy site_settings_admin_all on public.site_settings for all to authenticated
    using ((select private.is_staff('admin'))) with check ((select private.is_staff('admin')));

-- -----------------------------------------------------------------------------
-- 4. Data sensitif publik: hanya admin (tidak ada akses anon langsung)
-- -----------------------------------------------------------------------------
grant select, update, delete on public.aspirasi to authenticated;
create policy aspirasi_admin_select on public.aspirasi for select to authenticated using ((select private.is_staff('admin')));
create policy aspirasi_admin_update on public.aspirasi for update to authenticated using ((select private.is_staff('admin'))) with check ((select private.is_staff('admin')));
create policy aspirasi_admin_delete on public.aspirasi for delete to authenticated using ((select private.is_staff('admin')));

grant select, update, delete on public.contact_messages to authenticated;
create policy contact_messages_admin_select on public.contact_messages for select to authenticated using ((select private.is_staff('admin')));
create policy contact_messages_admin_update on public.contact_messages for update to authenticated using ((select private.is_staff('admin'))) with check ((select private.is_staff('admin')));
create policy contact_messages_admin_delete on public.contact_messages for delete to authenticated using ((select private.is_staff('admin')));

grant select on public.page_views to authenticated;
create policy page_views_admin_select on public.page_views for select to authenticated using ((select private.is_staff('admin')));

-- -----------------------------------------------------------------------------
-- 5. Bendahara Umum
-- -----------------------------------------------------------------------------
grant select, insert, update, delete on public.kas_transactions to authenticated;
create policy kas_select on public.kas_transactions for select to authenticated using ((select private.is_staff('bendum')));
create policy kas_insert on public.kas_transactions for insert to authenticated
    with check ((select private.is_staff('bendum')) and (created_by is null or created_by = (select auth.uid())));
create policy kas_update on public.kas_transactions for update to authenticated
    using ((select private.is_staff('bendum'))) with check ((select private.is_staff('bendum')));
create policy kas_delete on public.kas_transactions for delete to authenticated using ((select private.is_staff('bendum')));

-- -----------------------------------------------------------------------------
-- 6. Sekretaris Umum (LPJ juga dapat diverifikasi Bendahara)
-- -----------------------------------------------------------------------------
grant select, insert, update, delete on public.lpj_submissions to authenticated;
create policy lpj_select on public.lpj_submissions for select to authenticated using ((select private.is_staff('sekum', 'bendum')));
create policy lpj_insert on public.lpj_submissions for insert to authenticated
    with check ((select private.is_staff('sekum')) and (created_by is null or created_by = (select auth.uid())));
create policy lpj_update on public.lpj_submissions for update to authenticated
    using ((select private.is_staff('sekum', 'bendum'))) with check ((select private.is_staff('sekum', 'bendum')));
create policy lpj_delete on public.lpj_submissions for delete to authenticated using ((select private.is_staff('sekum')));

grant select, insert, update, delete on public.notulensi_rapat to authenticated;
create policy notulensi_select on public.notulensi_rapat for select to authenticated using ((select private.is_staff('sekum')));
create policy notulensi_insert on public.notulensi_rapat for insert to authenticated
    with check ((select private.is_staff('sekum')) and (created_by is null or created_by = (select auth.uid())));
create policy notulensi_update on public.notulensi_rapat for update to authenticated
    using ((select private.is_staff('sekum'))) with check ((select private.is_staff('sekum')));
create policy notulensi_delete on public.notulensi_rapat for delete to authenticated using ((select private.is_staff('sekum')));

grant select, insert, update, delete on public.surat_archives to authenticated;
create policy surat_select on public.surat_archives for select to authenticated using ((select private.is_staff('sekum')));
create policy surat_insert on public.surat_archives for insert to authenticated
    with check ((select private.is_staff('sekum')) and (created_by is null or created_by = (select auth.uid())));
create policy surat_update on public.surat_archives for update to authenticated
    using ((select private.is_staff('sekum'))) with check ((select private.is_staff('sekum')));
create policy surat_delete on public.surat_archives for delete to authenticated using ((select private.is_staff('sekum')));

grant select, insert, update, delete on public.presensi_sessions to authenticated;
create policy presensi_sessions_select on public.presensi_sessions for select to authenticated using ((select private.is_staff('sekum')));
create policy presensi_sessions_insert on public.presensi_sessions for insert to authenticated
    with check ((select private.is_staff('sekum')) and (created_by is null or created_by = (select auth.uid())));
create policy presensi_sessions_update on public.presensi_sessions for update to authenticated
    using ((select private.is_staff('sekum'))) with check ((select private.is_staff('sekum')));
create policy presensi_sessions_delete on public.presensi_sessions for delete to authenticated using ((select private.is_staff('sekum')));

grant select, insert, update, delete on public.presensi_entries to authenticated;
create policy presensi_entries_staff_all on public.presensi_entries for all to authenticated
    using ((select private.is_staff('sekum'))) with check ((select private.is_staff('sekum')));

-- -----------------------------------------------------------------------------
-- 7. Ekraf
-- -----------------------------------------------------------------------------
-- Katalog publik: TANPA cost_price (HPP) dan sales_count.
select private.grant_existing_columns('public.ekraf_products', 'select', 'anon', array[
    'id', 'sku', 'name', 'category', 'variant_info', 'stock', 'price', 'is_popular', 'created_at'
]);
create policy ekraf_products_public_read on public.ekraf_products
    for select to anon
    using (true);

grant select, insert, update, delete on public.ekraf_products to authenticated;
create policy ekraf_products_staff_select on public.ekraf_products for select to authenticated using ((select private.is_staff('adminekraf')));
create policy ekraf_products_staff_insert on public.ekraf_products for insert to authenticated with check ((select private.is_staff('adminekraf')));
create policy ekraf_products_staff_update on public.ekraf_products for update to authenticated using ((select private.is_staff('adminekraf'))) with check ((select private.is_staff('adminekraf')));
create policy ekraf_products_staff_delete on public.ekraf_products for delete to authenticated using ((select private.is_staff('adminekraf')));

-- Pesanan: staf hanya boleh mengubah STATUS (harga/pelanggan immutable via API).
-- Tidak ada DELETE: pesanan adalah catatan keuangan.
grant select, insert on public.ekraf_orders to authenticated;
grant update (status) on public.ekraf_orders to authenticated;
create policy ekraf_orders_staff_select on public.ekraf_orders for select to authenticated using ((select private.is_staff('adminekraf')));
create policy ekraf_orders_staff_insert on public.ekraf_orders for insert to authenticated
    with check ((select private.is_staff('adminekraf')) and (created_by is null or created_by = (select auth.uid())));
create policy ekraf_orders_staff_update on public.ekraf_orders for update to authenticated
    using ((select private.is_staff('adminekraf'))) with check ((select private.is_staff('adminekraf')));
