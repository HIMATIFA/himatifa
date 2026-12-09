-- =============================================================================
-- HIMATIFA — 0000 Baseline schema
-- -----------------------------------------------------------------------------
-- Skema ini DIREKONSTRUKSI dari kode aplikasi (tidak ada migration sebelumnya).
-- Seluruh statement bersifat idempoten:
--   * `create table if not exists`  -> tabel yang sudah ada di production TIDAK
--     diubah oleh file ini.
--   * kolom/constraint tambahan ditambahkan oleh migration berikutnya secara
--     aditif (`add column if not exists`, constraint `not valid`).
-- Aman dijalankan pada project baru (local/staging) maupun project production.
-- =============================================================================

create table if not exists public.profiles (
    id          uuid primary key references auth.users (id) on delete cascade,
    role        text not null,
    full_name   text,
    created_at  timestamptz not null default now()
);

create table if not exists public.berita (
    id            uuid primary key default gen_random_uuid(),
    title         text not null,
    slug          text unique,
    category      text,
    author        text,
    status        text not null default 'Draft',
    image         text,
    link          text,
    excerpt       text,
    content       text,
    views         integer not null default 0,
    published_at  date,
    created_at    timestamptz not null default now()
);

create table if not exists public.agenda (
    id           uuid primary key default gen_random_uuid(),
    title        text not null,
    type         text,
    status       text not null default 'Akan Datang',
    date         date,
    time         text,
    location     text,
    division     text,
    description  text,
    created_at   timestamptz not null default now()
);

create table if not exists public.events (
    id          uuid primary key default gen_random_uuid(),
    title       text not null,
    category    text,
    date        date,
    location    text,
    status      text,
    created_at  timestamptz not null default now()
);

create table if not exists public.bph_members (
    id          uuid primary key default gen_random_uuid(),
    name        text not null,
    nim         text,
    angkatan    text,
    role        text,
    division    text,
    period      text,
    status      text not null default 'Aktif',
    image       text,
    created_at  timestamptz not null default now()
);

create table if not exists public.aspirasi (
    id              uuid primary key default gen_random_uuid(),
    ticket_number   text not null,
    sentiment       text,
    category        text,
    is_anonymous    boolean not null default false,
    sender_name     text,
    sender_nim      text,
    message         text not null,
    status          text not null default 'Menunggu',
    admin_title     text,
    admin_response  text,
    resolved_at     timestamptz,
    created_at      timestamptz not null default now()
);

create table if not exists public.page_views (
    id                uuid primary key default gen_random_uuid(),
    path              text,
    page_title        text,
    category          text,
    visitor_id        text,
    session_id        text,
    referrer          text,
    device            text,
    duration_seconds  integer,
    created_at        timestamptz not null default now()
);

create table if not exists public.site_settings (
    key         text primary key,
    value       jsonb not null default '{}'::jsonb,
    updated_at  timestamptz not null default now()
);

create table if not exists public.kas_transactions (
    id                uuid primary key default gen_random_uuid(),
    transaction_date  date not null default current_date,
    description       text not null,
    type              text not null,
    category          text,
    amount            numeric(14, 2) not null default 0,
    created_by        uuid default auth.uid(),
    created_at        timestamptz not null default now()
);

create table if not exists public.lpj_submissions (
    id              uuid primary key default gen_random_uuid(),
    lpj_code        text,
    title           text not null,
    division        text,
    submitted_date  date default current_date,
    budget_planned  numeric(14, 2) default 0,
    budget_used     numeric(14, 2) default 0,
    status          text not null default 'Menunggu Verifikasi',
    notes           text,
    created_by      uuid default auth.uid(),
    created_at      timestamptz not null default now()
);

create table if not exists public.notulensi_rapat (
    id               uuid primary key default gen_random_uuid(),
    notulensi_code   text,
    title            text not null,
    category         text,
    meeting_date     date,
    leader           text,
    attendees_count  integer default 0,
    summary          text,
    created_by       uuid default auth.uid(),
    created_at       timestamptz not null default now()
);

create table if not exists public.surat_archives (
    id             uuid primary key default gen_random_uuid(),
    doc_code       text,
    title          text not null,
    category       text,
    uploader       text,
    uploaded_date  date default current_date,
    file_size      text,
    file_path      text,
    file_url       text,
    status         text not null default 'Menunggu',
    created_by     uuid default auth.uid(),
    created_at     timestamptz not null default now()
);

create table if not exists public.presensi_sessions (
    id             uuid primary key default gen_random_uuid(),
    session_code   text not null,
    event_name     text not null,
    session_date   date default current_date,
    total_members  integer default 0,
    status         text not null default 'Berlangsung',
    created_by     uuid default auth.uid(),
    created_at     timestamptz not null default now()
);

create table if not exists public.presensi_entries (
    id                 uuid primary key default gen_random_uuid(),
    session_id         uuid not null references public.presensi_sessions (id) on delete cascade,
    full_name          text not null,
    nim                text not null,
    division           text,
    attendance_status  text not null default 'Hadir',
    notes              text,
    checked_in_at      timestamptz not null default now()
);

create table if not exists public.ekraf_products (
    id            uuid primary key default gen_random_uuid(),
    sku           text,
    name          text not null,
    category      text,
    variant_info  text,
    stock         integer not null default 0,
    price         numeric(14, 2) not null default 0,
    cost_price    numeric(14, 2) default 0,
    sales_count   integer not null default 0,
    created_at    timestamptz not null default now()
);

create table if not exists public.ekraf_orders (
    id                uuid primary key default gen_random_uuid(),
    order_code        text not null,
    customer_name     text not null,
    customer_contact  text,
    customer_email    text,
    payment_method    text,
    product_id        uuid references public.ekraf_products (id) on delete set null,
    product_name      text,
    qty               integer not null default 1,
    unit_price        numeric(14, 2) not null default 0,
    admin_fee         numeric(14, 2) not null default 0,
    total_price       numeric(14, 2) not null default 0,
    order_date        date default current_date,
    status            text not null default 'Diproses',
    created_by        uuid,
    created_at        timestamptz not null default now()
);
