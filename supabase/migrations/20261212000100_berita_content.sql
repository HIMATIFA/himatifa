-- =============================================================================
-- HIMATIFA — Isi artikel berita ditulis langsung di website
-- -----------------------------------------------------------------------------
-- Kolom `content` (Markdown) sudah ada dan terbaca publik untuk berita Published;
-- kini diisi lewat editor dashboard. Batasi panjang agar tidak disalahgunakan
-- (selaras ARTICLE_MAX_LENGTH di lib/content/markdown.ts). Idempoten.
-- =============================================================================
select private.add_constraint_if_missing('public.berita', 'berita_content_length',
    'check (content is null or char_length(content) <= 100000)');
select private.add_constraint_if_missing('public.berita', 'berita_excerpt_length',
    'check (excerpt is null or char_length(excerpt) <= 1000)');
