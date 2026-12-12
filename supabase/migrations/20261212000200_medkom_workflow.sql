-- =============================================================================
-- HIMATIFA — Alur kerja Medkominfo: permintaan publikasi & kalender konten
-- -----------------------------------------------------------------------------
-- 1. publication_requests: departemen/panitia mengajukan poster, liputan, rilis,
--    dsb. lewat formulir publik (server action + rate limit, tanpa INSERT anon).
--    Pemohon melacak status lewat nomor tiket (tanpa data pribadi).
-- 2. content_plans: kalender rencana tayang konten (IG, TikTok, website, ...).
-- Idempoten.
-- =============================================================================

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;
revoke all on function private.touch_updated_at() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Permintaan publikasi
-- -----------------------------------------------------------------------------
create table if not exists public.publication_requests (
    id                 uuid primary key default gen_random_uuid(),
    ticket             text not null unique,
    requester_name     text not null check (char_length(requester_name) between 2 and 120),
    requester_division text not null check (char_length(requester_division) between 2 and 120),
    requester_contact  text not null check (char_length(requester_contact) between 5 and 120),
    request_type       text not null check (request_type in (
                           'Poster / Feed', 'Video / Reels', 'Liputan Kegiatan', 'Rilis Berita', 'Publikasi Ulang', 'Lainnya')),
    title              text not null check (char_length(title) between 3 and 160),
    brief              text not null check (char_length(brief) between 10 and 3000),
    event_date         date,
    deadline           date not null,
    reference_url      text check (reference_url is null or (char_length(reference_url) <= 500 and reference_url ~ '^https://[^\s"<>]+$')),
    status             text not null default 'Baru' check (status in ('Baru', 'Diterima', 'Dikerjakan', 'Selesai', 'Ditolak')),
    assignee           text check (assignee is null or char_length(assignee) <= 120),
    response_note      text check (response_note is null or char_length(response_note) <= 1000),
    result_url         text check (result_url is null or (char_length(result_url) <= 500 and result_url ~ '^https://[^\s"<>]+$')),
    handled_by         uuid references auth.users (id) on delete set null,
    created_at         timestamptz not null default now(),
    updated_at         timestamptz not null default now()
);
create index if not exists publication_requests_status_deadline_idx on public.publication_requests (status, deadline);
create index if not exists publication_requests_handled_by_idx on public.publication_requests (handled_by);

-- Kolom yang dikendalikan sistem tidak bisa dipalsukan saat pengajuan.
create or replace function private.publication_requests_intake()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    new.ticket := 'PUB-' || to_char(now(), 'YY') || '-' || private.random_code(6);
    new.status := 'Baru';
    new.assignee := null;
    new.response_note := null;
    new.result_url := null;
    new.handled_by := null;
    new.created_at := now();
    new.updated_at := now();
    return new;
end;
$$;
revoke all on function private.publication_requests_intake() from public, anon, authenticated;

-- Isi pengajuan milik pemohon; staf hanya mengubah kolom tindak lanjut.
create or replace function private.publication_requests_followup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if coalesce(auth.jwt() ->> 'role', '') = 'authenticated' then
        new.ticket := old.ticket;
        new.requester_name := old.requester_name;
        new.requester_division := old.requester_division;
        new.requester_contact := old.requester_contact;
        new.request_type := old.request_type;
        new.title := old.title;
        new.brief := old.brief;
        new.event_date := old.event_date;
        new.deadline := old.deadline;
        new.reference_url := old.reference_url;
        new.created_at := old.created_at;
        new.handled_by := auth.uid();
    end if;
    new.updated_at := now();
    return new;
end;
$$;
revoke all on function private.publication_requests_followup() from public, anon, authenticated;

drop trigger if exists publication_requests_10_intake on public.publication_requests;
create trigger publication_requests_10_intake
    before insert on public.publication_requests
    for each row execute function private.publication_requests_intake();
drop trigger if exists publication_requests_20_followup on public.publication_requests;
create trigger publication_requests_20_followup
    before update on public.publication_requests
    for each row execute function private.publication_requests_followup();

alter table public.publication_requests enable row level security;
revoke all on table public.publication_requests from public, anon, authenticated;
grant all on table public.publication_requests to service_role;
grant select, update, delete on table public.publication_requests to authenticated;

drop policy if exists publication_requests_staff_select on public.publication_requests;
drop policy if exists publication_requests_staff_update on public.publication_requests;
drop policy if exists publication_requests_staff_delete on public.publication_requests;
create policy publication_requests_staff_select on public.publication_requests
    for select to authenticated using ((select private.is_staff('medkom', 'medkom_staf')));
create policy publication_requests_staff_update on public.publication_requests
    for update to authenticated
    using ((select private.is_staff('medkom', 'medkom_staf')))
    with check ((select private.is_staff('medkom', 'medkom_staf')));
create policy publication_requests_staff_delete on public.publication_requests
    for delete to authenticated using ((select private.is_staff('medkom')));

-- Pelacakan oleh pemohon (server melakukan rate limiting). Tanpa nama & kontak.
create or replace function public.track_publication_request(p_ticket text)
returns table (
    ticket text,
    request_type text,
    title text,
    deadline date,
    status text,
    response_note text,
    result_url text,
    created_at timestamptz,
    updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
    select r.ticket, r.request_type, r.title, r.deadline, r.status, r.response_note, r.result_url, r.created_at, r.updated_at
    from public.publication_requests r
    where upper(r.ticket) = upper(btrim(coalesce(p_ticket, '')))
    limit 1
$$;
revoke all on function public.track_publication_request(text) from public, anon, authenticated;
grant execute on function public.track_publication_request(text) to service_role;

-- -----------------------------------------------------------------------------
-- 2. Kalender konten
-- -----------------------------------------------------------------------------
create table if not exists public.content_plans (
    id          uuid primary key default gen_random_uuid(),
    title       text not null check (char_length(title) between 3 and 160),
    platform    text not null check (platform in (
                    'Instagram Feed', 'Instagram Story', 'Instagram Reels', 'TikTok', 'YouTube', 'LinkedIn', 'Website', 'Lainnya')),
    planned_at  timestamptz not null,
    pic         text check (pic is null or char_length(pic) <= 120),
    status      text not null default 'Ide' check (status in ('Ide', 'Produksi', 'Siap Tayang', 'Tayang', 'Batal')),
    caption     text check (caption is null or char_length(caption) <= 2200),
    link        text check (link is null or (char_length(link) <= 500 and link ~ '^https://[^\s"<>]+$')),
    request_id  uuid references public.publication_requests (id) on delete set null,
    created_by  uuid default auth.uid() references auth.users (id) on delete set null,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);
create index if not exists content_plans_planned_at_idx on public.content_plans (planned_at);
create index if not exists content_plans_request_id_idx on public.content_plans (request_id);
create index if not exists content_plans_created_by_idx on public.content_plans (created_by);

drop trigger if exists content_plans_10_touch on public.content_plans;
create trigger content_plans_10_touch
    before update on public.content_plans
    for each row execute function private.touch_updated_at();

alter table public.content_plans enable row level security;
revoke all on table public.content_plans from public, anon, authenticated;
grant all on table public.content_plans to service_role;
grant select, insert, update, delete on table public.content_plans to authenticated;

drop policy if exists content_plans_staff_select on public.content_plans;
drop policy if exists content_plans_staff_insert on public.content_plans;
drop policy if exists content_plans_staff_update on public.content_plans;
drop policy if exists content_plans_staff_delete on public.content_plans;
create policy content_plans_staff_select on public.content_plans
    for select to authenticated using ((select private.is_staff('medkom', 'medkom_staf')));
create policy content_plans_staff_insert on public.content_plans
    for insert to authenticated
    with check ((select private.is_staff('medkom', 'medkom_staf')) and (created_by is null or created_by = (select auth.uid())));
create policy content_plans_staff_update on public.content_plans
    for update to authenticated
    using ((select private.is_staff('medkom', 'medkom_staf')))
    with check ((select private.is_staff('medkom', 'medkom_staf')));
create policy content_plans_staff_delete on public.content_plans
    for delete to authenticated using ((select private.is_staff('medkom', 'medkom_staf')));

-- -----------------------------------------------------------------------------
-- 3. Audit trail & realtime
-- -----------------------------------------------------------------------------
do $$
declare
    v_table text;
begin
    foreach v_table in array array['publication_requests', 'content_plans'] loop
        execute format('drop trigger if exists zz_audit_capture on public.%I', v_table);
        execute format(
            'create trigger zz_audit_capture after insert or update or delete on public.%I '
            'for each row execute function private.audit_capture()',
            v_table
        );
    end loop;
end;
$$;

do $$
begin
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables) then
        if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'publication_requests') then
            execute 'alter publication supabase_realtime add table public.publication_requests';
        end if;
        if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'content_plans') then
            execute 'alter publication supabase_realtime add table public.content_plans';
        end if;
    end if;
end;
$$;
