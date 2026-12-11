-- =============================================================================
-- HIMATIFA — 0500 Fitur: pendaftaran agenda, analytics, kategori, media, profil
-- -----------------------------------------------------------------------------
-- Melengkapi fitur yang sebelumnya hanya tampilan (mockup) atau tidak pernah
-- menulis ke database:
--   1. Pendaftaran peserta agenda (sebelumnya form palsu di /events).
--   2. Pencatatan kunjungan (page_views) + agregasi analytics di database.
--   3. Kategori konten (berita & agenda) yang dapat dikelola admin.
--   4. Bucket media publik untuk pustaka media admin.
--   5. Profil situs & sakelar fitur yang dapat dibaca publik.
-- Semua tulis-publik tetap lewat server Next.js (validasi + rate limit) yang
-- memanggil fungsi di bawah dengan service role.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Pendaftaran peserta agenda
-- -----------------------------------------------------------------------------
alter table public.agenda
    add column if not exists registration_open boolean not null default true,
    add column if not exists registration_quota integer;

alter table public.agenda drop constraint if exists agenda_registration_quota_check;
alter table public.agenda
    add constraint agenda_registration_quota_check
    check (registration_quota is null or registration_quota between 1 and 100000);

create table if not exists public.event_registrations (
    id          uuid primary key default gen_random_uuid(),
    agenda_id   uuid not null references public.agenda (id) on delete cascade,
    full_name   text not null,
    nim         text not null,
    whatsapp    text not null,
    created_at  timestamptz not null default now(),
    constraint event_registrations_full_name_check check (char_length(full_name) between 2 and 120),
    constraint event_registrations_nim_check check (nim ~ '^[0-9A-Z]{5,20}$'),
    constraint event_registrations_whatsapp_check check (whatsapp ~ '^\+?[0-9]{8,15}$'),
    constraint event_registrations_agenda_nim_key unique (agenda_id, nim)
);

create index if not exists event_registrations_agenda_created_idx
    on public.event_registrations (agenda_id, created_at);

alter table public.event_registrations enable row level security;
revoke all on table public.event_registrations from public, anon, authenticated;
grant all on table public.event_registrations to service_role;

-- Data pribadi peserta (NIM, WhatsApp): hanya admin. Tidak ada INSERT via API;
-- pendaftaran wajib lewat server (register_agenda_participant).
grant select, delete on table public.event_registrations to authenticated;
drop policy if exists event_registrations_admin_select on public.event_registrations;
drop policy if exists event_registrations_admin_delete on public.event_registrations;
create policy event_registrations_admin_select on public.event_registrations
    for select to authenticated using ((select private.is_staff('admin')));
create policy event_registrations_admin_delete on public.event_registrations
    for delete to authenticated using ((select private.is_staff('admin')));

create or replace function public.register_agenda_participant(
    p_agenda_id uuid,
    p_full_name text,
    p_nim text,
    p_whatsapp text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_name text := btrim(coalesce(p_full_name, ''));
    v_nim text := upper(regexp_replace(coalesce(p_nim, ''), '\s', '', 'g'));
    v_whatsapp text := regexp_replace(coalesce(p_whatsapp, ''), '[\s\-().]', '', 'g');
    v_agenda record;
    v_feature_open boolean;
    v_registered bigint;
    v_id uuid;
begin
    if char_length(v_name) < 2 or char_length(v_name) > 120 then
        raise exception 'HMT:INVALID_NAME' using errcode = '22023';
    end if;
    if v_nim !~ '^[0-9A-Z]{5,20}$' then
        raise exception 'HMT:INVALID_NIM' using errcode = '22023';
    end if;
    if v_whatsapp !~ '^\+?[0-9]{8,15}$' then
        raise exception 'HMT:INVALID_CONTACT' using errcode = '22023';
    end if;

    -- Kunci baris agenda: pengecekan kuota & insert terjadi atomik (tanpa race).
    select a.id, a.status, a.date, a.registration_open, a.registration_quota
    into v_agenda
    from public.agenda a
    where a.id = p_agenda_id
    for update;

    if not found or v_agenda.status = 'Draft' then
        raise exception 'HMT:AGENDA_NOT_FOUND' using errcode = 'P0002';
    end if;

    select coalesce(lower(s.value ->> 'allowEventRegistration'), 'true') <> 'false'
    into v_feature_open
    from public.site_settings s
    where s.key = 'site_features';

    if coalesce(v_feature_open, true) = false
       or v_agenda.registration_open = false
       or v_agenda.status = 'Selesai'
       or (v_agenda.date is not null
           and v_agenda.date < (now() at time zone 'UTC' + interval '7 hours')::date) then
        raise exception 'HMT:REGISTRATION_CLOSED' using errcode = '22023';
    end if;

    select count(*) into v_registered
    from public.event_registrations r
    where r.agenda_id = v_agenda.id;

    if v_agenda.registration_quota is not null and v_registered >= v_agenda.registration_quota then
        raise exception 'HMT:REGISTRATION_FULL' using errcode = '23514';
    end if;

    begin
        insert into public.event_registrations (agenda_id, full_name, nim, whatsapp)
        values (v_agenda.id, v_name, v_nim, v_whatsapp)
        returning id into v_id;
    exception when unique_violation then
        raise exception 'HMT:ALREADY_REGISTERED' using errcode = '23505';
    end;

    return jsonb_build_object(
        'registration_id', v_id,
        'registered', v_registered + 1,
        'quota', v_agenda.registration_quota
    );
end;
$$;
revoke all on function public.register_agenda_participant(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.register_agenda_participant(uuid, text, text, text) to service_role;

-- Ringkasan publik: hanya angka agregat (tanpa data peserta).
create or replace function public.get_agenda_registration_summary()
returns table (agenda_id uuid, registered bigint, quota integer, registration_open boolean)
language sql
stable
security definer
set search_path = ''
as $$
    select a.id,
           (select count(*) from public.event_registrations r where r.agenda_id = a.id),
           a.registration_quota,
           a.registration_open
    from public.agenda a
    where a.status <> 'Draft';
$$;
revoke all on function public.get_agenda_registration_summary() from public;
grant execute on function public.get_agenda_registration_summary() to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Analytics: pencatatan kunjungan & agregasi
-- -----------------------------------------------------------------------------
create index if not exists page_views_created_at_idx on public.page_views (created_at desc);
create index if not exists page_views_visitor_path_idx on public.page_views (visitor_id, path, created_at desc);

create or replace function public.track_page_view(
    p_path text,
    p_title text,
    p_category text,
    p_visitor_id text,
    p_session_id text,
    p_referrer text,
    p_device text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
    v_slug text;
    v_id uuid;
begin
    if p_path is null or char_length(p_path) > 300 or p_path !~ '^/[A-Za-z0-9/_.~%:-]*$' then
        raise exception 'HMT:INVALID_TRACKING' using errcode = '22023';
    end if;
    if coalesce(p_visitor_id, '') !~ v_uuid or coalesce(p_session_id, '') !~ v_uuid then
        raise exception 'HMT:INVALID_TRACKING' using errcode = '22023';
    end if;
    if coalesce(p_device, '') not in ('Mobile', 'Desktop / PC', 'Tablet / iPad') then
        raise exception 'HMT:INVALID_TRACKING' using errcode = '22023';
    end if;

    -- Satu pembaca dihitung sekali per 12 jam untuk tiap berita (anti-inflasi).
    v_slug := substring(p_path from '^/news/([A-Za-z0-9_.~%-]+)/?$');
    if v_slug is not null and not exists (
        select 1 from public.page_views v
        where v.visitor_id = p_visitor_id
          and v.path = p_path
          and v.created_at > now() - interval '12 hours'
    ) then
        update public.berita b
        set views = coalesce(b.views, 0) + 1
        where b.slug = v_slug and b.status = 'Published';
    end if;

    insert into public.page_views (path, page_title, category, visitor_id, session_id, referrer, device)
    values (
        p_path,
        nullif(left(btrim(coalesce(p_title, '')), 200), ''),
        nullif(left(btrim(coalesce(p_category, '')), 60), ''),
        p_visitor_id,
        p_session_id,
        nullif(left(btrim(coalesce(p_referrer, '')), 120), ''),
        p_device
    )
    returning id into v_id;
    return v_id;
end;
$$;
revoke all on function public.track_page_view(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.track_page_view(text, text, text, text, text, text, text) to service_role;

-- Durasi hanya bisa diisi sekali, oleh pemilik visitor_id, dalam 6 jam, maks 30 menit.
create or replace function public.record_page_view_duration(
    p_view_id uuid,
    p_visitor_id text,
    p_seconds integer
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_count integer;
begin
    update public.page_views v
    set duration_seconds = least(greatest(coalesce(p_seconds, 0), 0), 1800)
    where v.id = p_view_id
      and v.visitor_id = p_visitor_id
      and v.duration_seconds is null
      and v.created_at > now() - interval '6 hours';
    get diagnostics v_count = row_count;
    return v_count = 1;
end;
$$;
revoke all on function public.record_page_view_duration(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.record_page_view_duration(uuid, text, integer) to service_role;

-- Agregasi di database: tidak terpotong batas 1000 baris PostgREST dan data
-- mentah (visitor/session id) tidak perlu dikirim ke browser. Hari = WIB (UTC+7).
create or replace function public.get_site_analytics(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_days integer := least(greatest(coalesce(p_days, 30), 1), 366);
    v_today date := (now() at time zone 'UTC' + interval '7 hours')::date;
    v_cur_start timestamptz;
    v_prev_start timestamptz;
    v_result jsonb;
begin
    if not (select private.is_staff('admin')) then
        raise exception 'HMT:FORBIDDEN' using errcode = '42501';
    end if;

    v_cur_start := ((v_today - (v_days - 1))::timestamp - interval '7 hours') at time zone 'UTC';
    v_prev_start := v_cur_start - make_interval(days => v_days);

    with base as (
        select v.*,
               (v.created_at >= v_cur_start) as is_current,
               (v.created_at at time zone 'UTC' + interval '7 hours')::date as day
        from public.page_views v
        where v.created_at >= v_prev_start
    ),
    period as (
        select b.is_current,
               count(*) as pageviews,
               count(distinct b.visitor_id) as visitors,
               coalesce(avg(b.duration_seconds) filter (where b.duration_seconds is not null), 0) as avg_duration
        from base b
        group by b.is_current
    ),
    sessions as (
        select b.is_current, b.session_id, count(*) as views
        from base b
        group by b.is_current, b.session_id
    ),
    session_stats as (
        select s.is_current,
               count(*) as sessions,
               count(*) filter (where s.views = 1) as single_page
        from sessions s
        group by s.is_current
    ),
    daily as (
        select d::date as day,
               count(b.id) as pageviews,
               count(distinct b.visitor_id) as visitors
        from generate_series(v_today - (v_days - 1), v_today, interval '1 day') d
        left join base b on b.day = d::date and b.is_current
        group by d
        order by d
    ),
    referrers as (
        select coalesce(b.referrer, 'Akses Langsung (Direct URL)') as name, count(*) as visits
        from base b
        where b.is_current and b.referrer is distinct from 'Navigasi Internal Portal'
        group by 1
        order by 2 desc, 1
        limit 5
    ),
    devices as (
        select coalesce(b.device, 'Mobile') as device, count(*) as views
        from base b
        where b.is_current
        group by 1
    ),
    pages as (
        select b.path,
               max(b.page_title) as title,
               max(b.category) as category,
               count(*) filter (where b.is_current) as current,
               count(*) filter (where not b.is_current) as previous
        from base b
        group by b.path
        having count(*) filter (where b.is_current) > 0
        order by 4 desc, 1
        limit 8
    )
    select jsonb_build_object(
        'days', v_days,
        'current', jsonb_build_object(
            'pageviews', coalesce((select p.pageviews from period p where p.is_current), 0),
            'visitors', coalesce((select p.visitors from period p where p.is_current), 0),
            'avg_duration', coalesce((select round(p.avg_duration, 1) from period p where p.is_current), 0),
            'sessions', coalesce((select s.sessions from session_stats s where s.is_current), 0),
            'single_page_sessions', coalesce((select s.single_page from session_stats s where s.is_current), 0)
        ),
        'previous', jsonb_build_object(
            'pageviews', coalesce((select p.pageviews from period p where not p.is_current), 0),
            'visitors', coalesce((select p.visitors from period p where not p.is_current), 0),
            'avg_duration', coalesce((select round(p.avg_duration, 1) from period p where not p.is_current), 0),
            'sessions', coalesce((select s.sessions from session_stats s where not s.is_current), 0),
            'single_page_sessions', coalesce((select s.single_page from session_stats s where not s.is_current), 0)
        ),
        'daily', coalesce((select jsonb_agg(jsonb_build_object('date', d.day, 'pageviews', d.pageviews, 'visitors', d.visitors) order by d.day) from daily d), '[]'::jsonb),
        'referrers', coalesce((select jsonb_agg(jsonb_build_object('name', r.name, 'visits', r.visits) order by r.visits desc, r.name) from referrers r), '[]'::jsonb),
        'devices', coalesce((select jsonb_object_agg(dv.device, dv.views) from devices dv), '{}'::jsonb),
        'pages', coalesce((select jsonb_agg(jsonb_build_object('path', pg.path, 'title', pg.title, 'category', pg.category, 'current', pg.current, 'previous', pg.previous) order by pg.current desc, pg.path) from pages pg), '[]'::jsonb)
    )
    into v_result;

    return v_result;
end;
$$;
revoke all on function public.get_site_analytics(integer) from public, anon;
grant execute on function public.get_site_analytics(integer) to authenticated, service_role;

-- Retensi data kunjungan (default 400 hari), dijadwalkan oleh admin database.
create or replace function public.purge_page_views(p_older_than interval default interval '400 days')
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_count bigint;
begin
    if p_older_than < interval '30 days' then
        raise exception 'Retensi kunjungan minimal 30 hari' using errcode = '22023';
    end if;
    delete from public.page_views where created_at < now() - p_older_than;
    get diagnostics v_count = row_count;
    return v_count;
end;
$$;
revoke all on function public.purge_page_views(interval) from public, anon, authenticated;
grant execute on function public.purge_page_views(interval) to service_role;

-- -----------------------------------------------------------------------------
-- 3. Kategori konten (berita & agenda)
-- -----------------------------------------------------------------------------
create table if not exists public.content_categories (
    id           uuid primary key default gen_random_uuid(),
    name         text not null,
    slug         text not null,
    type         text not null,
    description  text,
    color        text not null default 'blue',
    sort_order   integer not null default 0,
    created_at   timestamptz not null default now(),
    constraint content_categories_name_check check (char_length(btrim(name)) between 2 and 60 and name = btrim(name)),
    constraint content_categories_slug_check check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 70),
    constraint content_categories_type_check check (type in ('Berita', 'Agenda')),
    constraint content_categories_description_check check (description is null or char_length(description) <= 300),
    constraint content_categories_color_check check (color in ('blue', 'emerald', 'amber', 'rose', 'violet', 'sky', 'indigo', 'slate')),
    constraint content_categories_sort_check check (sort_order between 0 and 10000),
    constraint content_categories_type_slug_key unique (type, slug),
    constraint content_categories_type_name_key unique (type, name)
);

insert into public.content_categories (name, slug, type, description, color, sort_order) values
    ('Liputan Kegiatan', 'liputan-kegiatan', 'Berita', 'Dokumentasi dan reportase kegiatan himpunan.', 'blue', 10),
    ('Rilis Pers', 'rilis-pers', 'Berita', 'Pernyataan resmi dan siaran pers HIMATIFA.', 'indigo', 20),
    ('Opini & Artikel', 'opini-artikel', 'Berita', 'Tulisan opini dan artikel populer mahasiswa.', 'violet', 30),
    ('Prestasi Mahasiswa', 'prestasi-mahasiswa', 'Berita', 'Capaian dan prestasi mahasiswa Informatika.', 'emerald', 40),
    ('Pengumuman', 'pengumuman', 'Berita', 'Informasi dan pengumuman penting.', 'amber', 50),
    ('Program Kerja', 'program-kerja', 'Agenda', 'Program kerja rutin dan unggulan departemen.', 'blue', 10),
    ('Rapat Internal', 'rapat-internal', 'Agenda', 'Rapat koordinasi pengurus.', 'slate', 20),
    ('Seminar / Workshop', 'seminar-workshop', 'Agenda', 'Seminar, pelatihan, dan workshop teknologi.', 'sky', 30),
    ('Lomba / Kompetisi', 'lomba-kompetisi', 'Agenda', 'Kompetisi internal maupun eksternal.', 'rose', 40),
    ('Pengabdian Masyarakat', 'pengabdian-masyarakat', 'Agenda', 'Bakti sosial dan pengabdian kepada masyarakat.', 'emerald', 50)
on conflict do nothing;

alter table public.content_categories enable row level security;
revoke all on table public.content_categories from public, anon, authenticated;
grant all on table public.content_categories to service_role;
grant select on table public.content_categories to anon, authenticated;
grant insert, update, delete on table public.content_categories to authenticated;

drop policy if exists content_categories_public_read on public.content_categories;
drop policy if exists content_categories_admin_insert on public.content_categories;
drop policy if exists content_categories_admin_update on public.content_categories;
drop policy if exists content_categories_admin_delete on public.content_categories;
create policy content_categories_public_read on public.content_categories
    for select to anon, authenticated using (true);
create policy content_categories_admin_insert on public.content_categories
    for insert to authenticated with check ((select private.is_staff('admin')));
create policy content_categories_admin_update on public.content_categories
    for update to authenticated using ((select private.is_staff('admin'))) with check ((select private.is_staff('admin')));
create policy content_categories_admin_delete on public.content_categories
    for delete to authenticated using ((select private.is_staff('admin')));

-- Ganti nama kategori: konten yang memakai nama lama ikut diperbarui (atomik).
create or replace function private.content_categories_rename()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.name is distinct from old.name then
        if old.type = 'Berita' then
            update public.berita set category = new.name where category = old.name;
        elsif old.type = 'Agenda' then
            update public.agenda set type = new.name where type = old.name;
        end if;
    end if;
    return new;
end;
$$;
revoke all on function private.content_categories_rename() from public, anon, authenticated;

drop trigger if exists content_categories_10_rename on public.content_categories;
create trigger content_categories_10_rename
    after update of name on public.content_categories
    for each row execute function private.content_categories_rename();

-- -----------------------------------------------------------------------------
-- 4. Bucket media publik (pustaka media admin)
-- -----------------------------------------------------------------------------
-- SVG sengaja tidak diizinkan (dapat memuat skrip).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists himatifa_media_admin_select on storage.objects;
drop policy if exists himatifa_media_admin_insert on storage.objects;
drop policy if exists himatifa_media_admin_update on storage.objects;
drop policy if exists himatifa_media_admin_delete on storage.objects;
-- Bucket publik: unduhan lewat URL publik tidak butuh SELECT; listing hanya admin.
create policy himatifa_media_admin_select on storage.objects
    for select to authenticated
    using (bucket_id = 'media' and (select private.is_staff('admin')));
create policy himatifa_media_admin_insert on storage.objects
    for insert to authenticated
    with check (bucket_id = 'media' and (select private.is_staff('admin')));
create policy himatifa_media_admin_update on storage.objects
    for update to authenticated
    using (bucket_id = 'media' and (select private.is_staff('admin')))
    with check (bucket_id = 'media' and (select private.is_staff('admin')));
create policy himatifa_media_admin_delete on storage.objects
    for delete to authenticated
    using (bucket_id = 'media' and (select private.is_staff('admin')));

-- -----------------------------------------------------------------------------
-- 5. Profil situs & sakelar fitur: dapat dibaca publik (bukan rahasia)
-- -----------------------------------------------------------------------------
drop policy if exists site_settings_public_maintenance on public.site_settings;
drop policy if exists site_settings_public_read on public.site_settings;
create policy site_settings_public_read on public.site_settings
    for select to anon
    using (key in ('maintenance_config', 'site_profile', 'site_features'));

-- -----------------------------------------------------------------------------
-- 6. Audit trail untuk tabel baru
-- -----------------------------------------------------------------------------
do $$
declare
    v_tables constant text[] := array['event_registrations', 'content_categories'];
    v_table text;
begin
    foreach v_table in array v_tables loop
        execute format('drop trigger if exists zz_audit_capture on public.%I', v_table);
        execute format(
            'create trigger zz_audit_capture after insert or update or delete on public.%I '
            'for each row execute function private.audit_capture()',
            v_table
        );
    end loop;
end;
$$;
