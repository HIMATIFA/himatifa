-- =============================================================================
-- HIMATIFA — Konten situs yang dikelola Kadep Medkominfo + dokumentasi agenda
-- -----------------------------------------------------------------------------
-- 1. site_settings: key announcement, home_faq, showcase, brand_kit dapat dibaca
--    publik dan ditulis Kadep Medkominfo (admin tetap penuh). Isi divalidasi di
--    trigger: panjang teks, jumlah item, dan tautan hanya https:// / path internal.
-- 2. agenda: tautan album dokumentasi + galeri foto (maks 12, https).
-- Idempoten.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helper validasi JSON (immutable, tanpa akses tabel)
-- -----------------------------------------------------------------------------
create or replace function private.jtext_ok(p_value jsonb, p_max integer, p_min integer default 0)
returns boolean
language sql
immutable
set search_path = ''
as $$
    select p_value is not null
       and jsonb_typeof(p_value) = 'string'
       and char_length(p_value #>> '{}') between p_min and p_max
$$;

-- '' | https://… | /path (bila p_relative) | '#' (bila p_hash)
create or replace function private.jurl_ok(p_value jsonb, p_relative boolean default false, p_hash boolean default false)
returns boolean
language sql
immutable
set search_path = ''
as $$
    select p_value is not null
       and jsonb_typeof(p_value) = 'string'
       and char_length(p_value #>> '{}') <= 500
       and (
            p_value #>> '{}' = ''
            or p_value #>> '{}' ~ '^https://[^\s"<>]+$'
            or (p_relative and p_value #>> '{}' ~ '^/[^/\\\s"<>][^\s"<>]*$')
            or (p_relative and p_value #>> '{}' = '/')
            or (p_hash and p_value #>> '{}' = '#')
       )
$$;

create or replace function private.jarray_ok(p_value jsonb, p_max integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
    select p_value is not null and jsonb_typeof(p_value) = 'array' and jsonb_array_length(p_value) <= p_max
$$;

create or replace function private.site_content_valid(p_key text, v jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
    item jsonb;
    tag jsonb;
begin
    if jsonb_typeof(v) is distinct from 'object' then
        return false;
    end if;

    if p_key = 'announcement' then
        return jsonb_typeof(v -> 'active') = 'boolean'
           and private.jtext_ok(v -> 'message', 280)
           and private.jurl_ok(v -> 'linkUrl', true)
           and private.jtext_ok(v -> 'linkLabel', 40)
           and coalesce(v ->> 'tone', '') in ('info', 'success', 'warning')
           and private.jtext_ok(v -> 'expiresAt', 10)
           and (v ->> 'expiresAt' = '' or v ->> 'expiresAt' ~ '^\d{4}-\d{2}-\d{2}$');
    end if;

    if p_key = 'home_faq' then
        if not private.jarray_ok(v -> 'items', 20) then return false; end if;
        for item in select * from jsonb_array_elements(v -> 'items') loop
            if not (jsonb_typeof(item) = 'object'
                    and private.jtext_ok(item -> 'question', 200, 3)
                    and private.jtext_ok(item -> 'answer', 1500, 3)
                    and jsonb_typeof(item -> 'linkToAspirasi') = 'boolean') then
                return false;
            end if;
        end loop;
        return true;
    end if;

    if p_key = 'showcase' then
        if not private.jarray_ok(v -> 'items', 30) then return false; end if;
        for item in select * from jsonb_array_elements(v -> 'items') loop
            if not (jsonb_typeof(item) = 'object'
                    and private.jtext_ok(item -> 'title', 120, 2)
                    and private.jtext_ok(item -> 'developer', 120, 2)
                    and private.jtext_ok(item -> 'desc', 600, 5)
                    and private.jarray_ok(item -> 'tags', 8)
                    and private.jurl_ok(item -> 'link', true, true)
                    and private.jurl_ok(item -> 'repo', false, true)
                    and private.jurl_ok(item -> 'image', true)) then
                return false;
            end if;
            for tag in select * from jsonb_array_elements(item -> 'tags') loop
                if not private.jtext_ok(tag, 30, 1) then return false; end if;
            end loop;
        end loop;
        return true;
    end if;

    if p_key = 'brand_kit' then
        if not (jsonb_typeof(v -> 'published') = 'boolean'
                and private.jarray_ok(v -> 'colors', 16)
                and private.jarray_ok(v -> 'fonts', 8)
                and private.jarray_ok(v -> 'assets', 24)
                and private.jtext_ok(v -> 'guidelines', 4000)) then
            return false;
        end if;
        for item in select * from jsonb_array_elements(v -> 'colors') loop
            if not (private.jtext_ok(item -> 'name', 40, 1)
                    and coalesce(item ->> 'hex', '') ~ '^#[0-9A-Fa-f]{6}$'
                    and private.jtext_ok(item -> 'usage', 120)) then
                return false;
            end if;
        end loop;
        for item in select * from jsonb_array_elements(v -> 'fonts') loop
            if not (private.jtext_ok(item -> 'name', 60, 1)
                    and private.jtext_ok(item -> 'usage', 120)
                    and private.jurl_ok(item -> 'url')) then
                return false;
            end if;
        end loop;
        for item in select * from jsonb_array_elements(v -> 'assets') loop
            if not (private.jtext_ok(item -> 'label', 80, 1)
                    and private.jurl_ok(item -> 'url', true)
                    and private.jtext_ok(item -> 'note', 160)) then
                return false;
            end if;
        end loop;
        return true;
    end if;

    return true;
end;
$$;

revoke all on function private.jtext_ok(jsonb, integer, integer) from public, anon, authenticated;
revoke all on function private.jurl_ok(jsonb, boolean, boolean) from public, anon, authenticated;
revoke all on function private.jarray_ok(jsonb, integer) from public, anon, authenticated;
revoke all on function private.site_content_valid(text, jsonb) from public, anon, authenticated;

-- Guard site_settings: logika lama (profil https & kewajiban MFA) + konten Medkom.
create or replace function private.site_settings_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    new.updated_at := now();
    -- Profil situs tampil di footer/kontak publik: tautan wajib https (cegah javascript:).
    if new.key = 'site_profile' and (
        jsonb_typeof(new.value) <> 'object'
        or exists (
            select 1
            from jsonb_each(coalesce(new.value -> 'social', '{}'::jsonb)) l
            where jsonb_typeof(l.value) <> 'string'
               or (l.value #>> '{}' <> '' and l.value #>> '{}' !~ '^https://[^\s"<>]+$')
        )
    ) then
        raise exception 'HMT:INVALID_SETTINGS' using errcode = '22023';
    end if;
    if new.key in ('announcement', 'home_faq', 'showcase', 'brand_kit')
       and not private.site_content_valid(new.key, new.value) then
        raise exception 'HMT:INVALID_SETTINGS' using errcode = '22023';
    end if;
    if new.key = 'security_config'
       and lower(coalesce(new.value ->> 'requireMfaForStaff', 'false')) = 'true'
       and coalesce(auth.jwt() ->> 'role', '') = 'authenticated'
       and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
        raise exception 'HMT:MFA_REQUIRED_TO_ENABLE' using errcode = '42501';
    end if;
    return new;
end;
$$;
revoke all on function private.site_settings_guard() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Policy: publik membaca, Kadep Medkominfo menulis (hanya key konten)
-- -----------------------------------------------------------------------------
drop policy if exists site_settings_public_read on public.site_settings;
create policy site_settings_public_read on public.site_settings
    for select to anon
    using (key in ('maintenance_config', 'site_profile', 'site_features',
                   'announcement', 'home_faq', 'showcase', 'brand_kit'));

drop policy if exists site_settings_medkom_select on public.site_settings;
drop policy if exists site_settings_medkom_insert on public.site_settings;
drop policy if exists site_settings_medkom_update on public.site_settings;
create policy site_settings_medkom_select on public.site_settings
    for select to authenticated
    using (key in ('announcement', 'home_faq', 'showcase', 'brand_kit') and (select private.is_staff('medkom')));
create policy site_settings_medkom_insert on public.site_settings
    for insert to authenticated
    with check (key in ('announcement', 'home_faq', 'showcase', 'brand_kit') and (select private.is_staff('medkom')));
create policy site_settings_medkom_update on public.site_settings
    for update to authenticated
    using (key in ('announcement', 'home_faq', 'showcase', 'brand_kit') and (select private.is_staff('medkom')))
    with check (key in ('announcement', 'home_faq', 'showcase', 'brand_kit') and (select private.is_staff('medkom')));

-- -----------------------------------------------------------------------------
-- 2. Dokumentasi agenda
-- -----------------------------------------------------------------------------
alter table public.agenda
    add column if not exists documentation_url text,
    add column if not exists gallery text[] not null default '{}';

select private.add_constraint_if_missing('public.agenda', 'agenda_documentation_url_https',
    'check (documentation_url is null or (char_length(documentation_url) <= 500 and documentation_url ~ ''^https://[^\s"<>]+$''))');
-- Tanpa fungsi (constraint dievaluasi dengan hak penulis): elemen tanpa spasi,
-- digabung spasi lalu dicocokkan sebagai daftar URL https. Loopback http
-- (127.0.0.1/localhost) diterima untuk Storage lokal saat pengembangan & uji E2E.
select private.add_constraint_if_missing('public.agenda', 'agenda_gallery_https',
    'check (cardinality(gallery) <= 12 and array_position(gallery, null) is null and (cardinality(gallery) = 0 or (cardinality(string_to_array(array_to_string(gallery, '' ''), '' '')) = cardinality(gallery) and char_length(array_to_string(gallery, '' '')) <= 6011 and array_to_string(gallery, '' '') ~ ''^(https://|http://(127\.0\.0\.1|localhost)(:[0-9]+)?/)[^\s"<>]+( (https://|http://(127\.0\.0\.1|localhost)(:[0-9]+)?/)[^\s"<>]+)*$'')))');
