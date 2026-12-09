-- =============================================================================
-- HIMATIFA — 0150 Schema hardening (aditif & aman untuk data production)
-- -----------------------------------------------------------------------------
-- * Kolom baru: token pelacakan pesanan, bukti bayar, penanda stok.
-- * Constraint integritas (NOT VALID: baris lama tidak dipaksa, baris baru wajib).
-- * Unique index (dilewati dengan NOTICE bila data lama masih duplikat).
-- * Tabel baru: contact_messages.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Ekraf: pesanan
-- -----------------------------------------------------------------------------
alter table public.ekraf_orders add column if not exists tracking_token uuid;
alter table public.ekraf_orders add column if not exists payment_proof_path text;
alter table public.ekraf_orders add column if not exists payment_proof_uploaded_at timestamptz;
alter table public.ekraf_orders add column if not exists stock_applied boolean not null default false;

-- Backfill token: satu checkout multi-item (ORD-X, ORD-X-2, ...) berbagi token yang sama.
with bases as (
    select distinct regexp_replace(order_code, '^(ORD-[0-9A-Za-z]+)-[0-9]+$', '\1') as base
    from public.ekraf_orders
    where tracking_token is null
),
tokens as (
    select base, gen_random_uuid() as token from bases
)
update public.ekraf_orders o
set tracking_token = t.token
from tokens t
where o.tracking_token is null
  and regexp_replace(o.order_code, '^(ORD-[0-9A-Za-z]+)-[0-9]+$', '\1') = t.base;

alter table public.ekraf_orders alter column tracking_token set default gen_random_uuid();
alter table public.ekraf_orders alter column tracking_token set not null;
create index if not exists ekraf_orders_tracking_token_idx on public.ekraf_orders (tracking_token);
create index if not exists ekraf_orders_created_at_idx on public.ekraf_orders (created_at desc);
select private.create_unique_index_if_clean('public.ekraf_orders', 'ekraf_orders_order_code_key', 'order_code');

select private.add_constraint_if_missing('public.ekraf_orders', 'ekraf_orders_qty_range', 'check (qty between 1 and 1000)');
select private.add_constraint_if_missing('public.ekraf_orders', 'ekraf_orders_amounts_non_negative',
    'check (unit_price >= 0 and admin_fee >= 0 and total_price >= 0)');
select private.add_constraint_if_missing('public.ekraf_orders', 'ekraf_orders_status_valid',
    $c$check (status in ('Diproses', 'Selesai', 'Batal'))$c$);
select private.add_constraint_if_missing('public.ekraf_orders', 'ekraf_orders_customer_lengths',
    'check (char_length(customer_name) <= 120 and coalesce(char_length(customer_contact), 0) <= 32 and coalesce(char_length(customer_email), 0) <= 254)');

-- -----------------------------------------------------------------------------
-- Ekraf: produk
-- -----------------------------------------------------------------------------
-- Badge "populer" untuk publik tanpa membuka angka penjualan (sales_count) & HPP.
alter table public.ekraf_products
    add column if not exists is_popular boolean generated always as (coalesce(sales_count, 0) >= 5) stored;

select private.add_constraint_if_missing('public.ekraf_products', 'ekraf_products_stock_non_negative', 'check (stock >= 0)');
select private.add_constraint_if_missing('public.ekraf_products', 'ekraf_products_price_non_negative', 'check (price >= 0)');

-- -----------------------------------------------------------------------------
-- Aspirasi
-- -----------------------------------------------------------------------------
select private.create_unique_index_if_clean('public.aspirasi', 'aspirasi_ticket_number_key', 'ticket_number');
create index if not exists aspirasi_status_idx on public.aspirasi (status, created_at desc);
select private.add_constraint_if_missing('public.aspirasi', 'aspirasi_status_valid',
    $c$check (status in ('Menunggu', 'Diproses', 'Selesai', 'Ditolak'))$c$);
select private.add_constraint_if_missing('public.aspirasi', 'aspirasi_lengths',
    'check (char_length(message) between 1 and 4000 and coalesce(char_length(sender_name), 0) <= 120 and coalesce(char_length(sender_nim), 0) <= 32)');

-- -----------------------------------------------------------------------------
-- Presensi
-- -----------------------------------------------------------------------------
select private.create_unique_index_if_clean('public.presensi_sessions', 'presensi_sessions_session_code_key', 'session_code');
select private.create_unique_index_if_clean('public.presensi_entries', 'presensi_entries_session_nim_key', 'session_id, nim');
select private.add_constraint_if_missing('public.presensi_entries', 'presensi_entries_status_valid',
    $c$check (attendance_status in ('Hadir', 'Izin', 'Sakit'))$c$);
select private.add_constraint_if_missing('public.presensi_entries', 'presensi_entries_lengths',
    'check (char_length(full_name) <= 120 and char_length(nim) <= 32 and coalesce(char_length(notes), 0) <= 500)');

-- -----------------------------------------------------------------------------
-- Keuangan & profil
-- -----------------------------------------------------------------------------
select private.add_constraint_if_missing('public.kas_transactions', 'kas_transactions_amount_non_negative', 'check (amount >= 0)');
select private.add_constraint_if_missing('public.kas_transactions', 'kas_transactions_type_valid',
    $c$check (type in ('income', 'expense'))$c$);
select private.add_constraint_if_missing('public.profiles', 'profiles_role_valid',
    $c$check (role in ('admin', 'sekum', 'bendum', 'adminekraf', 'ekraf'))$c$);

-- -----------------------------------------------------------------------------
-- Pesan dari formulir kontak publik (sebelumnya formulir tidak mengirim ke mana pun)
-- -----------------------------------------------------------------------------
create table if not exists public.contact_messages (
    id           uuid primary key default gen_random_uuid(),
    name         text not null check (char_length(name) between 2 and 120),
    institution  text check (institution is null or char_length(institution) <= 160),
    email        text not null check (char_length(email) between 5 and 254),
    category     text check (category is null or char_length(category) <= 80),
    message      text not null check (char_length(message) between 10 and 4000),
    status       text not null default 'Baru' check (status in ('Baru', 'Dibaca', 'Selesai', 'Spam')),
    handled_by   uuid references auth.users (id) on delete set null,
    handled_at   timestamptz,
    created_at   timestamptz not null default now()
);
create index if not exists contact_messages_created_at_idx on public.contact_messages (created_at desc);

-- Realtime: badge "Pesan Kontak" di sidebar admin ter-update langsung.
-- Event realtime tetap tunduk pada RLS (hanya admin yang menerima isi pesan).
-- Dijaga agar idempoten & aman bila publikasi tidak ada / bertipe FOR ALL TABLES.
do $$
begin
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables)
       and not exists (
           select 1 from pg_publication_tables
           where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'contact_messages'
       ) then
        execute 'alter publication supabase_realtime add table public.contact_messages';
    end if;
end
$$;
