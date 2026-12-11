-- =============================================================================
-- Performa & pemeliharaan database (temuan Performance Advisor Supabase):
--  1. Hapus index ganda warisan skema lama.
--  2. Index penutup untuk foreign key (join/ON DELETE tidak lagi full scan).
--  3. Retensi otomatis harian via pg_cron (bila ekstensi tersedia).
-- Idempoten: aman dijalankan ulang dan pada instalasi baru tanpa objek lama.
-- =============================================================================

-- 1. Index ganda --------------------------------------------------------------
-- page_views: idx_page_views_created_at (lama) identik dengan page_views_created_at_idx.
drop index if exists public.idx_page_views_created_at;

-- presensi_entries: constraint lama unique_nim_per_session identik dengan
-- index unik presensi_entries_session_nim_key (dibuat schema_hardening).
-- Constraint lama hanya dilepas bila index pengganti benar-benar ada.
do $$
begin
    if exists (
        select 1 from pg_constraint
        where conrelid = 'public.presensi_entries'::regclass and conname = 'unique_nim_per_session'
    ) and exists (
        select 1 from pg_indexes
        where schemaname = 'public' and tablename = 'presensi_entries' and indexname = 'presensi_entries_session_nim_key'
    ) then
        alter table public.presensi_entries drop constraint unique_nim_per_session;
    end if;
end;
$$;

-- 2. Index untuk foreign key ---------------------------------------------------
do $$
declare
    v_target record;
begin
    for v_target in
        select * from (values
            ('agenda', 'created_by'),
            ('berita', 'created_by'),
            ('bph_members', 'created_by'),
            ('contact_messages', 'handled_by'),
            ('ekraf_orders', 'created_by'),
            ('ekraf_orders', 'product_id'),
            ('ekraf_products', 'created_by'),
            ('kas_transactions', 'created_by'),
            ('lpj_submissions', 'created_by'),
            ('notulensi_rapat', 'created_by'),
            ('presensi_sessions', 'created_by'),
            ('surat_archives', 'created_by')
        ) as t(tbl, col)
    loop
        if exists (
            select 1 from information_schema.columns
            where table_schema = 'public' and table_name = v_target.tbl and column_name = v_target.col
        ) then
            execute format(
                'create index if not exists %I on public.%I (%I)',
                v_target.tbl || '_' || v_target.col || '_idx', v_target.tbl, v_target.col
            );
        end if;
    end loop;
end;
$$;

-- 3. Retensi otomatis ----------------------------------------------------------
-- Setiap hari 02.17 WIB (19.17 UTC): kunjungan & audit log > 400 hari dihapus.
-- Lingkungan tanpa pg_cron (mis. uji lokal) dilewati tanpa galat; kegagalan
-- penjadwalan tidak membatalkan migration (diperiksa di runbook).
do $$
begin
    if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
        create extension if not exists pg_cron;
        execute $cron$
            select cron.schedule(
                'himatifa-retention',
                '17 19 * * *',
                'select public.purge_page_views(); select public.purge_audit_log();'
            )
        $cron$;
    end if;
exception when others then
    raise warning 'Penjadwalan retensi (pg_cron) dilewati: %', sqlerrm;
end;
$$;
