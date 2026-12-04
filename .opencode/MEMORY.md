# WeAct project memory

## Development
- **Editing `src/app/globals.css` while `npm run dev` is running does not apply the change:** restart the dev server after theme or token edits. (2026-12-03)

## Database
- **`profiles_protect_last_admin` blocks deleting the last active `kepala_kantor`; Supabase Dashboard shows it as `Database error deleting user`:** create a second Kepala Kantor first, or disable the trigger in the same transaction as the deletion. (2026-12-03)

## Realtime
- **`postgres_changes` silently receives no events with `@supabase/ssr`:** await `supabase.auth.getSession()` and `supabase.realtime.setAuth()` before `channel.subscribe()`; otherwise the join uses the publishable key as anon and RLS filters every row even though status is `SUBSCRIBED`. (2026-12-04)

## Screenshots
- **Saat mengambil screenshot, tunggu label opsi Radix Select ter-hydrate (mis. “Semua proyek”, “Semua pelaksana”) sebelum capture; jika tidak, trigger tampil kosong.** (2026-12-04)

## Testing
- **`npm test` memakai runner bawaan Node tanpa resolusi alias `@/`:** nilai yang diimpor modul di bawah `tests/*.test.ts` harus memakai jalur relatif berakhiran `.ts` (mis. `./roles.ts`); `import type` dari alias aman karena di-strip. (2026-12-04)
