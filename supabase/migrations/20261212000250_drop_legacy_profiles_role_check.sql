-- =============================================================================
-- HIMATIFA — Hapus CHECK role lama di profiles (peninggalan skema dashboard)
-- -----------------------------------------------------------------------------
-- Production masih memiliki profiles_role_check yang hanya mengizinkan admin,
-- sekum, bendum, adminekraf. Constraint ini tidak tercatat di migration sehingga
-- role baru (ekraf, medkom, medkom_staf) tetap ditolak walau profiles_role_valid
-- sudah mengizinkannya. profiles_role_valid menjadi satu-satunya sumber aturan.
-- Idempoten.
-- =============================================================================
alter table public.profiles drop constraint if exists profiles_role_check;
