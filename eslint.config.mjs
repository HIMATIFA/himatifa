import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

const eslintConfig = defineConfig([
    ...nextVitals,
    ...nextTs,
    {
        rules: {
            // Larangan pola berbahaya (keamanan).
            'no-eval': 'error',
            'no-implied-eval': 'error',
            'no-new-func': 'error',
            'react/no-danger': 'warn',
            '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
            // Utang teknis lama: pola fetch-di-useEffect di halaman dashboard. Dibiarkan sebagai
            // peringatan agar CI tetap hijau sambil direfaktor bertahap (bukan isu keamanan).
            'react-hooks/set-state-in-effect': 'warn',
            // Optimizer next/image sengaja dimatikan (images.unoptimized, cegah open image proxy)
            // dan foto admin berasal dari URL bebas, jadi <img> biasa adalah pilihan yang disengaja.
            '@next/next/no-img-element': 'off',
        },
    },
    {
        // Service role key hanya boleh dipakai di kode server.
        files: ['app/**/*.tsx', 'components/**/*.tsx'],
        ignores: ['app/**/page.tsx', 'app/**/layout.tsx', 'app/**/route.ts'],
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    paths: [
                        { name: '@/lib/supabase/admin', message: 'Klien service-role hanya untuk Server Actions/Route Handlers.' },
                        { name: '@/lib/supabase/server', message: 'Gunakan getBrowserClient() di Client Component.' },
                    ],
                },
            ],
        },
    },
    {
        // Zod harus diimpor lewat lib/zod (mode jitless) agar tidak memicu pelanggaran CSP eval.
        files: ['app/**/*.{ts,tsx}', 'components/**/*.{ts,tsx}', 'lib/**/*.{ts,tsx}'],
        ignores: ['lib/zod.ts'],
        rules: {
            // Nama aturan berbeda dari blok service-role di atas agar keduanya berlaku bersamaan.
            '@typescript-eslint/no-restricted-imports': [
                'error',
                { paths: [{ name: 'zod', message: "Impor z dari '@/lib/zod' (mode jitless, aman untuk CSP)." }] },
            ],
        },
    },
    {
        // Modul yang dipakai Client Component di halaman publik harus bebas zod (~380 KB);
        // skema validasi ditaruh di *-schema.ts / validation.ts (server & admin).
        files: [
            'lib/content/site-profile.ts',
            'lib/content/maintenance.ts',
            'lib/content/use-site-profile.ts',
            'lib/analytics/page-view.ts',
            'lib/security/sanitize.ts',
            'components/layout/**/*.tsx',
            'components/providers/**/*.tsx',
            'components/analytics/**/*.tsx',
        ],
        rules: {
            // Ditempatkan setelah blok zod (nama aturan sama) dan memuat ulang larangan zod langsung.
            '@typescript-eslint/no-restricted-imports': [
                'error',
                {
                    paths: [{ name: 'zod', message: "Impor z dari '@/lib/zod' (mode jitless, aman untuk CSP)." }],
                    patterns: [
                        {
                            group: ['@/lib/zod', '@/lib/security/validation', '@/lib/content/site-profile-schema', '@/lib/analytics/page-view-schema'],
                            message: 'Modul ini dimuat di bundle publik: jangan menarik zod. Pindahkan validasi ke modul *-schema / server.',
                        },
                    ],
                },
            ],
        },
    },
    globalIgnores(['.next/**', 'out/**', 'build/**', 'coverage/**', 'next-env.d.ts', 'node_modules/**']),
])

export default eslintConfig
