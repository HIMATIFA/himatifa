-- =============================================================================
-- Pembersihan objek lama yang ditemukan di production setelah rilis hardening
-- (Security Advisor + inspeksi trigger, 2026-12-11). Idempoten.
--
-- 1. trg_ekraf_order_stock / handle_ekraf_order_stock()
--    Trigger stok lama (AFTER) memotong stok saat pesanan 'Selesai'. Trigger baru
--    ekraf_orders_20_stock melakukan hal yang sama (dengan penanda stock_applied),
--    sehingga stok terpotong DUA KALI. Logika stok kini hanya di trigger baru.
--
-- 2. on_auth_user_created / handle_new_user()
--    Membuat profil otomatis dengan role dari raw_user_meta_data (default
--    'adminekraf'): siapa pun yang bisa membuat akun dapat memilih role sendiri,
--    dan setiap undangan langsung mendapat akses Ekraf. Role kini HANYA diberikan
--    admin lewat tabel profiles (runbook §6.1).
--
-- 3. get_user_role()
--    Helper SECURITY DEFINER lama yang dipakai policy lama (sudah dihapus).
--    Dihapus bila tidak ada lagi yang bergantung; bila masih ada, aksesnya dicabut.
--
-- 4. ekraf_orders_payment_method_check
--    Constraint lama hanya menerima SeaBank/DANA/'Tunai / QRIS', sehingga pesanan
--    QRIS dinamis ('QRIS') ditolak. Daftar diperluas, nilai lama tetap sah.
--
-- 5. page_views (device 'Smartphone', duration_seconds default 0)
--    Pencatat kunjungan memakai 'Mobile' dan mengisi durasi pada baris yang masih
--    NULL. Data lama dinormalisasi, default lama dibuang, constraint diperbarui.
-- =============================================================================

drop trigger if exists trg_ekraf_order_stock on public.ekraf_orders;
drop function if exists public.handle_ekraf_order_stock();

drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();

do $$
begin
    if to_regprocedure('public.get_user_role()') is null then
        return;
    end if;
    begin
        drop function public.get_user_role();
    exception when dependent_objects_still_exist then
        raise notice 'get_user_role() masih dipakai objek lain; akses publik dicabut, fungsi dipertahankan.';
        revoke all on function public.get_user_role() from public, anon, authenticated;
        alter function public.get_user_role() set search_path = public, pg_temp;
    end;
end;
$$;

-- 4. Metode pembayaran
alter table public.ekraf_orders drop constraint if exists ekraf_orders_payment_method_check;
alter table public.ekraf_orders add constraint ekraf_orders_payment_method_check
    check (payment_method in ('SeaBank', 'DANA', 'Tunai / QRIS', 'QRIS'));

-- 5. Kunjungan halaman
alter table public.page_views drop constraint if exists page_views_device_check;
update public.page_views set device = 'Mobile' where device = 'Smartphone';
-- Durasi 0 dari default lama berarti "belum tercatat" (pencatat baru tidak pernah menulis 0
-- tanpa melewati baris NULL lebih dulu).
update public.page_views set duration_seconds = null where duration_seconds = 0;
alter table public.page_views alter column duration_seconds drop default;
alter table public.page_views alter column device drop default;
alter table public.page_views add constraint page_views_device_check
    check (device in ('Mobile', 'Desktop / PC', 'Tablet / iPad'));
