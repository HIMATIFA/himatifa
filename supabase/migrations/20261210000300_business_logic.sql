-- =============================================================================
-- HIMATIFA — 0300 Business logic: integritas data & fungsi untuk server
-- -----------------------------------------------------------------------------
-- Invarian bisnis ditegakkan di DATABASE (trigger), sehingga tetap berlaku
-- walaupun ada bug di aplikasi atau ada yang memanggil API langsung:
--   * harga & total pesanan selalu dihitung dari ekraf_products
--   * stok berkurang/kembali otomatis saat status pesanan berubah
--   * tiket aspirasi & kode presensi dibuat dengan CSPRNG
--   * aspirasi baru selalu berstatus 'Menunggu' & anonimitas dijaga
-- Fungsi untuk alur publik hanya dapat dieksekusi `service_role` (server Next.js
-- yang sudah melakukan validasi, rate limiting, dan cek origin).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Ekraf: integritas harga
-- -----------------------------------------------------------------------------
create or replace function private.ekraf_orders_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_product record;
begin
    if new.product_id is not null then
        select p.id, p.name, p.price
        into v_product
        from public.ekraf_products p
        where p.id = new.product_id;

        if not found then
            raise exception 'HMT:PRODUCT_NOT_FOUND' using errcode = 'P0002';
        end if;

        new.unit_price := v_product.price;
        new.product_name := v_product.name;
    end if;

    new.qty := coalesce(new.qty, 1);
    new.admin_fee := coalesce(new.admin_fee, 0);
    new.unit_price := coalesce(new.unit_price, 0);
    new.total_price := new.unit_price * new.qty + new.admin_fee;
    new.tracking_token := coalesce(new.tracking_token, gen_random_uuid());
    new.order_date := coalesce(new.order_date, current_date);
    new.stock_applied := false;
    return new;
end;
$$;

drop trigger if exists ekraf_orders_10_integrity on public.ekraf_orders;
create trigger ekraf_orders_10_integrity
    before insert on public.ekraf_orders
    for each row execute function private.ekraf_orders_integrity();

-- -----------------------------------------------------------------------------
-- Ekraf: stok mengikuti status pesanan
-- -----------------------------------------------------------------------------
create or replace function private.ekraf_orders_apply_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_rows integer;
begin
    if new.product_id is null then
        return new;
    end if;
    -- Hanya bereaksi pada perubahan status yang nyata.
    if tg_op = 'UPDATE' and new.status is not distinct from old.status then
        return new;
    end if;

    if new.status = 'Selesai' and not coalesce(new.stock_applied, false) then
        update public.ekraf_products
        set stock = stock - new.qty,
            sales_count = coalesce(sales_count, 0) + new.qty
        where id = new.product_id
          and stock >= new.qty;
        get diagnostics v_rows = row_count;
        if v_rows = 0 then
            raise exception 'HMT:OUT_OF_STOCK' using errcode = '23514',
                detail = format('Stok tidak mencukupi untuk pesanan %s', new.order_code);
        end if;
        new.stock_applied := true;
    elsif new.status is distinct from 'Selesai' and coalesce(new.stock_applied, false) then
        update public.ekraf_products
        set stock = stock + new.qty,
            sales_count = greatest(coalesce(sales_count, 0) - new.qty, 0)
        where id = new.product_id;
        new.stock_applied := false;
    end if;
    return new;
end;
$$;

drop trigger if exists ekraf_orders_20_stock on public.ekraf_orders;
create trigger ekraf_orders_20_stock
    before insert or update of status on public.ekraf_orders
    for each row execute function private.ekraf_orders_apply_stock();

-- -----------------------------------------------------------------------------
-- Ekraf: pembuatan pesanan publik (atomik, harga dari database)
-- -----------------------------------------------------------------------------
create or replace function public.create_ekraf_order(
    p_customer_name text,
    p_customer_contact text,
    p_customer_email text,
    p_payment_option text,
    p_items jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_name text := btrim(coalesce(p_customer_name, ''));
    v_contact text := regexp_replace(coalesce(p_customer_contact, ''), '[\s\-().]', '', 'g');
    v_email text := lower(btrim(coalesce(p_customer_email, '')));
    v_payment_method text;
    v_admin_fee numeric := 0;
    v_base text;
    v_token uuid := gen_random_uuid();
    v_item record;
    v_product record;
    v_idx integer := 0;
    v_subtotal numeric := 0;
    v_count integer;
begin
    if char_length(v_name) < 2 or char_length(v_name) > 120 then
        raise exception 'HMT:INVALID_NAME' using errcode = '22023';
    end if;
    if v_contact !~ '^\+?[0-9]{8,15}$' then
        raise exception 'HMT:INVALID_CONTACT' using errcode = '22023';
    end if;
    if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
        raise exception 'HMT:INVALID_EMAIL' using errcode = '22023';
    end if;

    case p_payment_option
        -- QRIS dicatat terpisah agar server dapat membuat QRIS dinamis bernominal pas.
        when 'qris' then v_payment_method := 'QRIS'; v_admin_fee := 1000;
        when 'cod' then v_payment_method := 'Tunai / QRIS';
        when 'seabank' then v_payment_method := 'SeaBank';
        when 'dana' then v_payment_method := 'DANA';
        else raise exception 'HMT:INVALID_PAYMENT' using errcode = '22023';
    end case;

    if p_items is null or jsonb_typeof(p_items) <> 'array' then
        raise exception 'HMT:INVALID_ITEMS' using errcode = '22023';
    end if;
    select count(*) into v_count from jsonb_array_elements(p_items);
    if v_count < 1 or v_count > 20 then
        raise exception 'HMT:INVALID_ITEMS' using errcode = '22023';
    end if;
    if exists (
        select 1 from jsonb_array_elements(p_items) e
        where case
            when coalesce(jsonb_typeof(e -> 'qty'), 'missing') <> 'number'
              or coalesce(jsonb_typeof(e -> 'product_id'), 'missing') <> 'string'
              or char_length(e ->> 'product_id') > 64 then true
            else (e ->> 'qty')::numeric <> trunc((e ->> 'qty')::numeric)
              or (e ->> 'qty')::numeric < 1
              or (e ->> 'qty')::numeric > 50
        end
    ) then
        raise exception 'HMT:INVALID_ITEMS' using errcode = '22023';
    end if;

    -- Kode pesanan acak (32^6 ≈ 1 miliar kombinasi) + token pelacakan UUIDv4.
    loop
        v_base := 'ORD-' || private.random_code(6);
        exit when not exists (
            select 1 from public.ekraf_orders o
            where o.order_code = v_base or o.order_code like v_base || '-%'
        );
    end loop;

    for v_item in
        select e ->> 'product_id' as product_id,
               sum((e ->> 'qty')::integer) as qty,
               min(t.ord) as first_ord
        from jsonb_array_elements(p_items) with ordinality as t(e, ord)
        group by e ->> 'product_id'
        order by min(t.ord)
    loop
        if v_item.qty > 50 then
            raise exception 'HMT:INVALID_ITEMS' using errcode = '22023';
        end if;

        select p.id, p.name, p.price, p.stock
        into v_product
        from public.ekraf_products p
        where p.id::text = v_item.product_id;

        if not found then
            raise exception 'HMT:PRODUCT_NOT_FOUND' using errcode = 'P0002';
        end if;
        if coalesce(v_product.stock, 0) < v_item.qty then
            raise exception 'HMT:OUT_OF_STOCK' using errcode = '23514', detail = v_product.name;
        end if;

        v_idx := v_idx + 1;
        insert into public.ekraf_orders (
            order_code, customer_name, customer_contact, customer_email, payment_method,
            product_id, product_name, qty, unit_price, admin_fee, total_price,
            order_date, status, tracking_token
        ) values (
            case when v_idx = 1 then v_base else v_base || '-' || v_idx end,
            v_name, v_contact, v_email, v_payment_method,
            v_product.id, v_product.name, v_item.qty, v_product.price,
            case when v_idx = 1 then v_admin_fee else 0 end,
            0, current_date, 'Diproses', v_token
        );
        v_subtotal := v_subtotal + v_product.price * v_item.qty;
    end loop;

    return jsonb_build_object(
        'order_code', v_base,
        'tracking_token', v_token,
        'subtotal', v_subtotal,
        'admin_fee', v_admin_fee,
        'total', v_subtotal + v_admin_fee,
        'item_count', v_idx
    );
end;
$$;
revoke all on function public.create_ekraf_order(text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_ekraf_order(text, text, text, text, jsonb) to service_role;

-- -----------------------------------------------------------------------------
-- Aspirasi: intake aman
-- -----------------------------------------------------------------------------
create or replace function private.aspirasi_intake()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    new.ticket_number := 'ASP-' || to_char(now(), 'YY') || '-' || private.random_code(6);
    new.status := 'Menunggu';
    new.admin_title := null;
    new.admin_response := null;
    new.resolved_at := null;
    new.created_at := now();
    if coalesce(new.is_anonymous, false) then
        new.sender_name := 'Anonim Mahasiswa';
        new.sender_nim := null;
    end if;
    return new;
end;
$$;

drop trigger if exists aspirasi_10_intake on public.aspirasi;
create trigger aspirasi_10_intake
    before insert on public.aspirasi
    for each row execute function private.aspirasi_intake();

-- Statistik publik (agregat, tanpa data pribadi)
create or replace function public.get_aspirasi_public_stats()
returns table (total bigint, handled bigint)
language sql
stable
security definer
set search_path = ''
as $$
    select count(*)::bigint,
           count(*) filter (where a.status in ('Selesai', 'Diproses'))::bigint
    from public.aspirasi a
$$;

-- Aspirasi yang sudah ditanggapi (sudah dimoderasi). Tanpa nama, NIM, tiket.
create or replace function public.get_aspirasi_public_feed(p_limit integer default 6)
returns table (
    id text,
    category text,
    sentiment text,
    status text,
    admin_title text,
    message text,
    admin_response text,
    resolved_at timestamptz,
    created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
    select a.id::text, a.category, a.sentiment, a.status, a.admin_title, a.message,
           a.admin_response, a.resolved_at::timestamptz, a.created_at::timestamptz
    from public.aspirasi a
    where a.status = 'Selesai'
      and nullif(btrim(coalesce(a.admin_response, '')), '') is not null
    order by coalesce(a.resolved_at::timestamptz, a.created_at::timestamptz) desc
    limit least(greatest(coalesce(p_limit, 6), 1), 20)
$$;

revoke all on function public.get_aspirasi_public_stats() from public;
revoke all on function public.get_aspirasi_public_feed(integer) from public;
grant execute on function public.get_aspirasi_public_stats() to anon, authenticated, service_role;
grant execute on function public.get_aspirasi_public_feed(integer) to anon, authenticated, service_role;

-- Pelacakan tiket (server melakukan rate limiting). Tanpa nama & NIM pengirim.
create or replace function public.track_aspirasi(p_ticket text)
returns table (
    ticket_number text,
    category text,
    sentiment text,
    status text,
    message text,
    admin_title text,
    admin_response text,
    resolved_at timestamptz,
    created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
    select a.ticket_number, a.category, a.sentiment, a.status, a.message, a.admin_title,
           a.admin_response, a.resolved_at::timestamptz, a.created_at::timestamptz
    from public.aspirasi a
    where upper(a.ticket_number) = upper(btrim(coalesce(p_ticket, '')))
    limit 1
$$;
revoke all on function public.track_aspirasi(text) from public, anon, authenticated;
grant execute on function public.track_aspirasi(text) to service_role;

-- -----------------------------------------------------------------------------
-- Presensi: kode sesi kuat & check-in publik
-- -----------------------------------------------------------------------------
create or replace function private.presensi_session_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.session_code is null or new.session_code !~ '^PRES-[0-9A-Z]{8}$' then
        new.session_code := 'PRES-' || private.random_code(8);
    end if;
    return new;
end;
$$;

drop trigger if exists presensi_sessions_10_code on public.presensi_sessions;
create trigger presensi_sessions_10_code
    before insert on public.presensi_sessions
    for each row execute function private.presensi_session_code();

create or replace function public.get_presensi_session(p_session_code text)
returns table (session_code text, event_name text, session_date date, status text)
language sql
stable
security definer
set search_path = ''
as $$
    select s.session_code, s.event_name, s.session_date::date, s.status
    from public.presensi_sessions s
    where s.session_code = upper(btrim(coalesce(p_session_code, '')))
    limit 1
$$;

create or replace function public.presensi_checkin(
    p_session_code text,
    p_full_name text,
    p_nim text,
    p_division text,
    p_attendance_status text,
    p_notes text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_session record;
    v_name text := btrim(coalesce(p_full_name, ''));
    v_nim text := upper(regexp_replace(coalesce(p_nim, ''), '\s', '', 'g'));
    v_division text := nullif(btrim(coalesce(p_division, '')), '');
    v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
    v_status text := coalesce(p_attendance_status, 'Hadir');
begin
    select s.id, s.event_name, s.status
    into v_session
    from public.presensi_sessions s
    where s.session_code = upper(btrim(coalesce(p_session_code, '')));

    if not found then
        raise exception 'HMT:SESSION_NOT_FOUND' using errcode = 'P0002';
    end if;
    if v_session.status <> 'Berlangsung' then
        raise exception 'HMT:SESSION_CLOSED' using errcode = '22023';
    end if;
    if char_length(v_name) < 2 or char_length(v_name) > 120 then
        raise exception 'HMT:INVALID_NAME' using errcode = '22023';
    end if;
    if v_nim !~ '^[0-9A-Z]{5,20}$' then
        raise exception 'HMT:INVALID_NIM' using errcode = '22023';
    end if;
    if v_status not in ('Hadir', 'Izin', 'Sakit') then
        raise exception 'HMT:INVALID_STATUS' using errcode = '22023';
    end if;
    if v_division is not null and char_length(v_division) > 80 then
        raise exception 'HMT:INVALID_DIVISION' using errcode = '22023';
    end if;
    if v_notes is not null and char_length(v_notes) > 500 then
        raise exception 'HMT:INVALID_NOTES' using errcode = '22023';
    end if;
    if exists (
        select 1 from public.presensi_entries e
        where e.session_id = v_session.id and upper(e.nim) = v_nim
    ) then
        raise exception 'HMT:ALREADY_CHECKED_IN' using errcode = '23505';
    end if;

    insert into public.presensi_entries (session_id, full_name, nim, division, attendance_status, notes)
    values (v_session.id, v_name, v_nim, v_division, v_status, v_notes);

    return jsonb_build_object('event_name', v_session.event_name, 'checked_in_at', now());
end;
$$;

revoke all on function public.get_presensi_session(text) from public, anon, authenticated;
revoke all on function public.presensi_checkin(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.get_presensi_session(text) to service_role;
grant execute on function public.presensi_checkin(text, text, text, text, text, text) to service_role;

-- -----------------------------------------------------------------------------
-- site_settings: kewajiban MFA hanya bisa diaktifkan dari sesi AAL2
-- (mencegah admin mengunci dirinya sendiri / akun admin curian mengubahnya).
-- -----------------------------------------------------------------------------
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
    if new.key = 'security_config'
       and lower(coalesce(new.value ->> 'requireMfaForStaff', 'false')) = 'true'
       and coalesce(auth.jwt() ->> 'role', '') = 'authenticated'
       and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
        raise exception 'HMT:MFA_REQUIRED_TO_ENABLE' using errcode = '42501';
    end if;
    return new;
end;
$$;

drop trigger if exists site_settings_10_guard on public.site_settings;
create trigger site_settings_10_guard
    before insert or update on public.site_settings
    for each row execute function private.site_settings_guard();

revoke all on function private.ekraf_orders_integrity() from public, anon, authenticated;
revoke all on function private.ekraf_orders_apply_stock() from public, anon, authenticated;
revoke all on function private.aspirasi_intake() from public, anon, authenticated;
revoke all on function private.presensi_session_code() from public, anon, authenticated;
revoke all on function private.site_settings_guard() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Audit trail untuk semua tabel bisnis
-- -----------------------------------------------------------------------------
do $$
declare
    v_tables constant text[] := array[
        'profiles', 'berita', 'agenda', 'events', 'bph_members', 'aspirasi',
        'site_settings', 'kas_transactions', 'lpj_submissions', 'notulensi_rapat',
        'surat_archives', 'presensi_sessions', 'presensi_entries',
        'ekraf_products', 'ekraf_orders', 'contact_messages'
    ];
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
