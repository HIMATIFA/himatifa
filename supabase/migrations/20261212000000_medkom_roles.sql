-- =============================================================================
-- HIMATIFA — Role Departemen MEDKOMINFO
-- -----------------------------------------------------------------------------
-- Konten publik (berita, agenda, kategori, media), kanal masuk (aspirasi, pesan
-- kontak) dan analitik kini dikelola Departemen MEDKOMINFO, bukan hanya admin
-- (Ketua Himpunan). Dua tingkat:
--   * medkom       — Kepala Departemen: kelola penuh & menyetujui publikasi.
--   * medkom_staf  — Staf: menulis berita sebagai Draft / "Review" (menunggu
--                    persetujuan), mengunggah media. Tidak bisa menerbitkan.
-- Admin tetap lolos semua pemeriksaan (private.is_staff selalu menerima admin).
-- Idempoten.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Role baru
-- -----------------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_role_valid;
alter table public.profiles add constraint profiles_role_valid
    check (role in ('admin', 'sekum', 'bendum', 'adminekraf', 'ekraf', 'medkom', 'medkom_staf'));

-- -----------------------------------------------------------------------------
-- 2. Berita: alur review (Draft → Review → Published)
-- -----------------------------------------------------------------------------
update public.berita set status = 'Published' where status is null;
select private.add_constraint_if_missing('public.berita', 'berita_status_valid',
    $c$check (status in ('Published', 'Draft', 'Review', 'Archived'))$c$);

drop policy if exists berita_admin_select on public.berita;
drop policy if exists berita_admin_insert on public.berita;
drop policy if exists berita_admin_update on public.berita;
drop policy if exists berita_admin_delete on public.berita;
drop policy if exists berita_staff_select on public.berita;
drop policy if exists berita_staff_insert on public.berita;
drop policy if exists berita_staff_update on public.berita;
drop policy if exists berita_staff_delete on public.berita;

create policy berita_staff_select on public.berita for select to authenticated
    using ((select private.is_staff('medkom', 'medkom_staf')));
-- Staf hanya menyentuh naskah yang belum terbit, dan tidak bisa menerbitkannya.
create policy berita_staff_insert on public.berita for insert to authenticated
    with check (
        (select private.is_staff('medkom'))
        or ((select private.is_staff('medkom_staf')) and status in ('Draft', 'Review'))
    );
create policy berita_staff_update on public.berita for update to authenticated
    using (
        (select private.is_staff('medkom'))
        or ((select private.is_staff('medkom_staf')) and status in ('Draft', 'Review'))
    )
    with check (
        (select private.is_staff('medkom'))
        or ((select private.is_staff('medkom_staf')) and status in ('Draft', 'Review'))
    );
create policy berita_staff_delete on public.berita for delete to authenticated
    using (
        (select private.is_staff('medkom'))
        or ((select private.is_staff('medkom_staf')) and status in ('Draft', 'Review'))
    );

-- -----------------------------------------------------------------------------
-- 3. Agenda, pendaftar agenda, kategori: Kepala Departemen
-- -----------------------------------------------------------------------------
drop policy if exists agenda_admin_select on public.agenda;
drop policy if exists agenda_admin_insert on public.agenda;
drop policy if exists agenda_admin_update on public.agenda;
drop policy if exists agenda_admin_delete on public.agenda;
drop policy if exists agenda_staff_select on public.agenda;
drop policy if exists agenda_staff_insert on public.agenda;
drop policy if exists agenda_staff_update on public.agenda;
drop policy if exists agenda_staff_delete on public.agenda;
create policy agenda_staff_select on public.agenda for select to authenticated using ((select private.is_staff('medkom')));
create policy agenda_staff_insert on public.agenda for insert to authenticated with check ((select private.is_staff('medkom')));
create policy agenda_staff_update on public.agenda for update to authenticated
    using ((select private.is_staff('medkom'))) with check ((select private.is_staff('medkom')));
create policy agenda_staff_delete on public.agenda for delete to authenticated using ((select private.is_staff('medkom')));

drop policy if exists event_registrations_admin_select on public.event_registrations;
drop policy if exists event_registrations_admin_delete on public.event_registrations;
drop policy if exists event_registrations_staff_select on public.event_registrations;
drop policy if exists event_registrations_staff_delete on public.event_registrations;
create policy event_registrations_staff_select on public.event_registrations
    for select to authenticated using ((select private.is_staff('medkom')));
create policy event_registrations_staff_delete on public.event_registrations
    for delete to authenticated using ((select private.is_staff('medkom')));

drop policy if exists content_categories_admin_insert on public.content_categories;
drop policy if exists content_categories_admin_update on public.content_categories;
drop policy if exists content_categories_admin_delete on public.content_categories;
drop policy if exists content_categories_staff_insert on public.content_categories;
drop policy if exists content_categories_staff_update on public.content_categories;
drop policy if exists content_categories_staff_delete on public.content_categories;
create policy content_categories_staff_insert on public.content_categories
    for insert to authenticated with check ((select private.is_staff('medkom')));
create policy content_categories_staff_update on public.content_categories
    for update to authenticated using ((select private.is_staff('medkom'))) with check ((select private.is_staff('medkom')));
create policy content_categories_staff_delete on public.content_categories
    for delete to authenticated using ((select private.is_staff('medkom')));

-- -----------------------------------------------------------------------------
-- 4. Kanal masuk (aspirasi, pesan kontak) & analitik: Kepala Departemen + admin
-- -----------------------------------------------------------------------------
drop policy if exists aspirasi_admin_select on public.aspirasi;
drop policy if exists aspirasi_admin_update on public.aspirasi;
drop policy if exists aspirasi_admin_delete on public.aspirasi;
drop policy if exists aspirasi_staff_select on public.aspirasi;
drop policy if exists aspirasi_staff_update on public.aspirasi;
drop policy if exists aspirasi_staff_delete on public.aspirasi;
create policy aspirasi_staff_select on public.aspirasi for select to authenticated using ((select private.is_staff('medkom')));
create policy aspirasi_staff_update on public.aspirasi for update to authenticated
    using ((select private.is_staff('medkom'))) with check ((select private.is_staff('medkom')));
create policy aspirasi_staff_delete on public.aspirasi for delete to authenticated using ((select private.is_staff('medkom')));

drop policy if exists contact_messages_admin_select on public.contact_messages;
drop policy if exists contact_messages_admin_update on public.contact_messages;
drop policy if exists contact_messages_admin_delete on public.contact_messages;
drop policy if exists contact_messages_staff_select on public.contact_messages;
drop policy if exists contact_messages_staff_update on public.contact_messages;
drop policy if exists contact_messages_staff_delete on public.contact_messages;
create policy contact_messages_staff_select on public.contact_messages
    for select to authenticated using ((select private.is_staff('medkom')));
create policy contact_messages_staff_update on public.contact_messages
    for update to authenticated using ((select private.is_staff('medkom'))) with check ((select private.is_staff('medkom')));
create policy contact_messages_staff_delete on public.contact_messages
    for delete to authenticated using ((select private.is_staff('medkom')));

drop policy if exists page_views_admin_select on public.page_views;
drop policy if exists page_views_staff_select on public.page_views;
create policy page_views_staff_select on public.page_views
    for select to authenticated using ((select private.is_staff('medkom')));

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
    if not (select private.is_staff('medkom')) then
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

-- -----------------------------------------------------------------------------
-- 5. Pustaka media: Kepala Departemen & staf
-- -----------------------------------------------------------------------------
drop policy if exists himatifa_media_admin_select on storage.objects;
drop policy if exists himatifa_media_admin_insert on storage.objects;
drop policy if exists himatifa_media_admin_update on storage.objects;
drop policy if exists himatifa_media_admin_delete on storage.objects;
drop policy if exists himatifa_media_staff_select on storage.objects;
drop policy if exists himatifa_media_staff_insert on storage.objects;
drop policy if exists himatifa_media_staff_update on storage.objects;
drop policy if exists himatifa_media_staff_delete on storage.objects;
create policy himatifa_media_staff_select on storage.objects
    for select to authenticated
    using (bucket_id = 'media' and (select private.is_staff('medkom', 'medkom_staf')));
create policy himatifa_media_staff_insert on storage.objects
    for insert to authenticated
    with check (bucket_id = 'media' and (select private.is_staff('medkom', 'medkom_staf')));
create policy himatifa_media_staff_update on storage.objects
    for update to authenticated
    using (bucket_id = 'media' and (select private.is_staff('medkom', 'medkom_staf')))
    with check (bucket_id = 'media' and (select private.is_staff('medkom', 'medkom_staf')));
create policy himatifa_media_staff_delete on storage.objects
    for delete to authenticated
    using (bucket_id = 'media' and (select private.is_staff('medkom', 'medkom_staf')));

-- -----------------------------------------------------------------------------
-- 6. Tautan media sosial: diubah Kepala Departemen tanpa akses ke pengaturan lain
-- -----------------------------------------------------------------------------
-- Hanya objek `social` di dalam site_profile yang diganti; validasi https tetap
-- ditegakkan trigger site_settings_guard, dan perubahan tercatat di audit log.
create or replace function public.update_site_social(p_social jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_allowed constant text[] := array['instagram', 'linkedin', 'github', 'youtube', 'tiktok'];
    v_clean jsonb := '{}'::jsonb;
    v_key text;
    v_value text;
    v_profile jsonb;
begin
    if not (select private.is_staff('medkom')) then
        raise exception 'HMT:FORBIDDEN' using errcode = '42501';
    end if;
    if p_social is null or jsonb_typeof(p_social) <> 'object' then
        raise exception 'HMT:INVALID_SETTINGS' using errcode = '22023';
    end if;

    foreach v_key in array v_allowed loop
        if p_social ? v_key then
            if jsonb_typeof(p_social -> v_key) <> 'string' then
                raise exception 'HMT:INVALID_SETTINGS' using errcode = '22023';
            end if;
            v_value := btrim(p_social ->> v_key);
            if char_length(v_value) > 200 then
                raise exception 'HMT:INVALID_SETTINGS' using errcode = '22023';
            end if;
            v_clean := v_clean || jsonb_build_object(v_key, v_value);
        end if;
    end loop;

    select value into v_profile from public.site_settings where key = 'site_profile' for update;
    if v_profile is null or jsonb_typeof(v_profile) <> 'object' then
        v_profile := '{}'::jsonb;
    end if;
    v_profile := jsonb_set(
        v_profile,
        '{social}',
        coalesce(case when jsonb_typeof(v_profile -> 'social') = 'object' then v_profile -> 'social' end, '{}'::jsonb) || v_clean
    );

    insert into public.site_settings (key, value) values ('site_profile', v_profile)
    on conflict (key) do update set value = excluded.value;

    return v_profile -> 'social';
end;
$$;
revoke all on function public.update_site_social(jsonb) from public, anon;
grant execute on function public.update_site_social(jsonb) to authenticated, service_role;
