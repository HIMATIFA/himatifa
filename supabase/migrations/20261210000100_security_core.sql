-- =============================================================================
-- HIMATIFA — 0100 Security core
-- -----------------------------------------------------------------------------
-- * Schema `private` : fungsi & tabel internal. TIDAK diekspos Data API
--   (PostgREST hanya mengekspos schema yang terdaftar, default: public).
-- * Helper otorisasi berbasis `profiles.role` (+ MFA/AAL2) yang dipakai RLS.
-- * Rate limiter terdistribusi (dipakai server Next.js via service role).
-- * Audit log append-only untuk semua mutasi data penting.
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public;
-- Role API butuh USAGE agar policy RLS bisa memanggil fungsi helper di sini.
-- Schema ini tidak diekspos PostgREST, jadi fungsi tidak bisa dipanggil via REST.
grant usage on schema private to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Utilitas migration
-- -----------------------------------------------------------------------------

-- Menambahkan constraint hanya jika belum ada. `NOT VALID` = baris lama tidak
-- divalidasi (aman untuk data production yang sudah ada), baris baru wajib lolos.
create or replace function private.add_constraint_if_missing(
    p_table regclass,
    p_name text,
    p_definition text
) returns void
language plpgsql
set search_path = ''
as $$
begin
    if not exists (
        select 1 from pg_catalog.pg_constraint
        where conrelid = p_table and conname = p_name
    ) then
        execute format('alter table %s add constraint %I %s not valid', p_table, p_name, p_definition);
    end if;
end;
$$;

-- Membuat unique index hanya jika data saat ini memang unik. Jika ada duplikat,
-- index dilewati dengan NOTICE agar migration tidak gagal di production.
create or replace function private.create_unique_index_if_clean(
    p_table regclass,
    p_index_name text,
    p_columns text
) returns void
language plpgsql
set search_path = ''
as $$
declare
    v_dupes bigint;
begin
    if exists (select 1 from pg_catalog.pg_class where relname = p_index_name and relkind = 'i') then
        return;
    end if;
    execute format(
        'select count(*) from (select 1 from %s group by %s having count(*) > 1) d',
        p_table, p_columns
    ) into v_dupes;
    if v_dupes > 0 then
        raise notice 'Unique index % dilewati: % grup duplikat pada %(%). Bersihkan data lalu jalankan ulang.',
            p_index_name, v_dupes, p_table, p_columns;
        return;
    end if;
    execute format('create unique index %I on %s (%s)', p_index_name, p_table, p_columns);
end;
$$;

-- Kode acak Crockford base32 (tanpa I, L, O, U) dari CSPRNG `gen_random_uuid()`.
-- Byte versi/variant UUID v4 dibuang agar distribusi karakter tetap seragam.
create or replace function private.random_code(p_length integer)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
    v_alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    v_bytes bytea := ''::bytea;
    v_uuid bytea;
    v_out text := '';
    i integer;
begin
    if p_length is null or p_length < 1 or p_length > 64 then
        raise exception 'random_code: panjang tidak valid' using errcode = '22023';
    end if;
    while length(v_bytes) < p_length loop
        v_uuid := uuid_send(gen_random_uuid());
        v_bytes := v_bytes
            || substring(v_uuid from 1 for 6)
            || substring(v_uuid from 8 for 1)
            || substring(v_uuid from 10 for 7);
    end loop;
    for i in 0 .. p_length - 1 loop
        v_out := v_out || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
    end loop;
    return v_out;
end;
$$;

-- -----------------------------------------------------------------------------
-- Identitas & otorisasi
-- -----------------------------------------------------------------------------

create or replace function private.normalize_role(p_role text)
returns text
language sql
immutable
set search_path = ''
as $$
    select case when p_role = 'ekraf' then 'adminekraf' else p_role end
$$;

-- Role aplikasi user saat ini (dari tabel profiles, BUKAN dari user_metadata
-- yang bisa diubah sendiri oleh user).
create or replace function private.app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select private.normalize_role(p.role)
    from public.profiles p
    where p.id = auth.uid()
$$;

create or replace function private.setting_bool(p_key text, p_field text, p_default boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(
        (select case lower(s.value ->> p_field) when 'true' then true when 'false' then false end
         from public.site_settings s
         where s.key = p_key),
        p_default
    )
$$;

create or replace function private.mfa_required_for_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select private.setting_bool('security_config', 'requireMfaForStaff', false)
$$;

create or replace function private.has_verified_mfa(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1 from auth.mfa_factors f
        where f.user_id = p_user and f.status = 'verified'
    )
$$;

-- Lolos jika sesi sudah AAL2, atau MFA tidak diwajibkan DAN user belum pernah
-- mendaftarkan faktor MFA. User yang sudah punya faktor MFA wajib AAL2, sehingga
-- password curian saja tidak cukup untuk mengakses data via REST API.
create or replace function private.mfa_satisfied()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
        or (
            not private.mfa_required_for_staff()
            and not private.has_verified_mfa(auth.uid())
        )
$$;

-- TRUE jika user adalah admin ATAU memiliki salah satu role yang diminta,
-- dan memenuhi kebijakan MFA. Dipakai oleh seluruh policy RLS staf.
create or replace function private.is_staff(variadic p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(
        (
            select r = 'admin' or r = any (p_roles)
            from (select private.app_role() as r) x
            where r is not null
        ),
        false
    ) and private.mfa_satisfied()
$$;

revoke all on all functions in schema private from public;
grant execute on function private.normalize_role(text) to anon, authenticated, service_role;
grant execute on function private.app_role() to anon, authenticated, service_role;
grant execute on function private.setting_bool(text, text, boolean) to anon, authenticated, service_role;
grant execute on function private.mfa_required_for_staff() to anon, authenticated, service_role;
grant execute on function private.has_verified_mfa(uuid) to anon, authenticated, service_role;
grant execute on function private.mfa_satisfied() to anon, authenticated, service_role;
grant execute on function private.is_staff(text[]) to anon, authenticated, service_role;

-- Kebijakan keamanan yang boleh dibaca user login (tanpa membuka tabel settings).
create or replace function public.staff_security_policy()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
    select jsonb_build_object(
        'requireMfaForStaff', private.mfa_required_for_staff(),
        'role', private.app_role()
    )
$$;
revoke all on function public.staff_security_policy() from public, anon;
grant execute on function public.staff_security_policy() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Rate limiter terdistribusi (fixed window)
-- -----------------------------------------------------------------------------

create table if not exists private.rate_limits (
    bucket        text not null,
    key           text not null,
    window_start  timestamptz not null default now(),
    hits          integer not null default 0,
    primary key (bucket, key)
);
create index if not exists rate_limits_window_start_idx on private.rate_limits (window_start);
revoke all on private.rate_limits from public, anon, authenticated;

-- Menambah `p_cost` hit (0 = hanya membaca) pada window aktif dan mengembalikan
-- jumlah hit serta kapan window berakhir. Keputusan allow/deny dibuat di server.
create or replace function public.consume_rate_limit(
    p_bucket text,
    p_key text,
    p_window_seconds integer,
    p_cost integer default 1
)
returns table (hits integer, reset_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_now timestamptz := clock_timestamp();
    v_hits integer;
    v_start timestamptz;
begin
    if p_bucket is null or p_key is null
       or length(p_bucket) > 64 or length(p_key) > 200
       or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 * 7
       or p_cost is null or p_cost < 0 or p_cost > 1000 then
        raise exception 'consume_rate_limit: argumen tidak valid' using errcode = '22023';
    end if;

    insert into private.rate_limits as r (bucket, key, window_start, hits)
    values (p_bucket, p_key, v_now, p_cost)
    on conflict (bucket, key) do update
        set hits = case
                when r.window_start <= v_now - make_interval(secs => p_window_seconds) then p_cost
                else r.hits + p_cost
            end,
            window_start = case
                when r.window_start <= v_now - make_interval(secs => p_window_seconds) then v_now
                else r.window_start
            end
    returning r.hits, r.window_start into v_hits, v_start;

    -- Pembersihan oportunistik baris kedaluwarsa (tanpa butuh pg_cron).
    if random() < 0.02 then
        delete from private.rate_limits where window_start < v_now - interval '8 days';
    end if;

    hits := v_hits;
    reset_at := v_start + make_interval(secs => p_window_seconds);
    return next;
end;
$$;

create or replace function public.reset_rate_limit(p_bucket text, p_key text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
    delete from private.rate_limits where bucket = p_bucket and key = p_key
$$;

revoke all on function public.consume_rate_limit(text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.reset_rate_limit(text, text) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, text, integer, integer) to service_role;
grant execute on function public.reset_rate_limit(text, text) to service_role;

-- -----------------------------------------------------------------------------
-- Audit log (append-only)
-- -----------------------------------------------------------------------------

create table if not exists public.audit_log (
    id              bigint generated always as identity primary key,
    occurred_at     timestamptz not null default now(),
    actor_id        uuid,
    actor_role      text,
    api_role        text,
    action          text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
    table_name      text not null,
    record_id       text,
    changed_fields  text[],
    old_data        jsonb,
    new_data        jsonb
);
create index if not exists audit_log_occurred_at_idx on public.audit_log (occurred_at desc);
create index if not exists audit_log_table_record_idx on public.audit_log (table_name, record_id);
create index if not exists audit_log_actor_idx on public.audit_log (actor_id, occurred_at desc);

alter table public.audit_log enable row level security;
-- Tidak ada role API yang boleh mengubah/menghapus log, termasuk service_role.
revoke all on public.audit_log from public, anon, authenticated, service_role;
grant select on public.audit_log to authenticated, service_role;

drop policy if exists audit_log_admin_read on public.audit_log;
create policy audit_log_admin_read on public.audit_log
    for select to authenticated
    using ((select private.is_staff('admin')));

create or replace function private.audit_capture()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_old jsonb;
    v_new jsonb;
    v_changed text[];
begin
    if tg_op in ('UPDATE', 'DELETE') then
        v_old := to_jsonb(old);
    end if;
    if tg_op in ('INSERT', 'UPDATE') then
        v_new := to_jsonb(new);
    end if;

    if tg_op = 'UPDATE' then
        select array_agg(n.key order by n.key)
        into v_changed
        from jsonb_each(v_new) n
        where n.value is distinct from (v_old -> n.key);

        if v_changed is null then
            return null; -- UPDATE tanpa perubahan: tidak dicatat
        end if;
        -- Penghitung baca berita bertambah tiap kunjungan: bukan mutasi oleh pengguna,
        -- tidak dicatat agar audit log tidak dibanjiri.
        if tg_table_name = 'berita' and v_changed = array['views'] then
            return null;
        end if;
    end if;

    insert into public.audit_log (
        actor_id, actor_role, api_role, action, table_name, record_id,
        changed_fields, old_data, new_data
    ) values (
        auth.uid(),
        private.app_role(),
        coalesce(auth.jwt() ->> 'role', session_user),
        tg_op,
        tg_table_name,
        coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'key', v_old ->> 'key'),
        v_changed,
        v_old,
        v_new
    );
    return null;
end;
$$;
revoke all on function private.audit_capture() from public, anon, authenticated;

-- Ringkasan & pembersihan audit lama (retensi default 400 hari), untuk dijadwalkan
-- manual/pg_cron oleh admin database. Hanya service_role.
create or replace function public.purge_audit_log(p_older_than interval default interval '400 days')
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_count bigint;
begin
    if p_older_than < interval '90 days' then
        raise exception 'Retensi audit minimal 90 hari' using errcode = '22023';
    end if;
    delete from public.audit_log where occurred_at < now() - p_older_than;
    get diagnostics v_count = row_count;
    return v_count;
end;
$$;
revoke all on function public.purge_audit_log(interval) from public, anon, authenticated;
grant execute on function public.purge_audit_log(interval) to service_role;
