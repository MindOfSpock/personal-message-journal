PERSONAL MESSAGE JOURNAL — VERSION 4

WHAT'S NEW
- Optional Supabase account sign-up and sign-in.
- Optional encrypted cloud synchronisation.
- Journal entries are encrypted in the browser with AES-GCM before upload.
- Encryption key is derived on-device from your passphrase using PBKDF2-SHA-256.
- Your encryption passphrase is never sent to Supabase.
- Existing IndexedDB entries are preserved; cloud sync only starts when you press Sync now.
- Local-first operation: writing, searching, editing, deleting, copying and TXT export continue to use this device's IndexedDB.
- Local deletion markers are retained so deletions can sync to other devices.

INSTALL / UPDATE ON GITHUB PAGES
1. Keep a copy of your current journal files as a backup.
2. Replace the website files with the contents of this package, keeping the icons folder.
3. Do not delete browser site data or clear IndexedDB. The app keeps the same database name and existing entries.
4. Open the GitHub Pages website and reload. If the old version remains, close and reopen the installed app or reload the website once more so the service worker can update.

FIRST-TIME CLOUD SETUP
1. Open Cloud sync in the journal.
2. Create an account using your email and an account password, or sign in if you already created one.
3. If email confirmation is enabled, confirm the email before signing in.
4. Choose a separate encryption passphrase of at least 12 characters. On first setup, enter it in both passphrase fields.
5. On another device, sign in to the same account and enter the same encryption passphrase. The passphrase is not recoverable by Supabase.
6. Press Sync now when you are ready. The first sync merges local and cloud entries by entry ID and update time; it does not replace the whole local journal.

IMPORTANT SECURITY / BACKUP NOTES
- The Supabase URL and publishable key are included in app.js. A publishable key is intended for browser use. Never put a Supabase secret key or service_role key in this website.
- Database Row Level Security must remain enabled on both public.journal_entries and public.journal_vault, with the user-specific policies created during setup.
- Cloud entry contents are encrypted before upload. Metadata such as account ID, entry IDs, update timestamps and deletion timestamps remains visible to the database provider.
- The vault salt is stored in Supabase; the encryption passphrase and derived key are not.
- If you lose the encryption passphrase, the cloud copy cannot be decrypted. Supabase cannot reset it. Keep independent TXT backups in a safe place.
- This is an early version of sync. Use Copy all / Export TXT before the first sync and test with non-sensitive sample entries first. Do not treat cloud sync as your only backup.
- Conflict handling uses the most recent update timestamp; if two devices edit the same entry at nearly the same time, the later timestamp wins.
- The app does not automatically sync in the background. You choose when to press Sync now.

LOCAL STORAGE
The IndexedDB database remains named "personal-message-journal". Existing V3 entries are retained. Version 4 adds a separate tombstones store for synchronising deletions.


V4.1 UPDATE
- Improved Supabase library loading: tries jsDelivr, then unpkg.
- Displays a more useful setup error if both CDNs fail.
- Existing IndexedDB database name and schema are unchanged.


V4.2 — Remember this device
- Optional opt-in stores the non-extractable Web Crypto AES-GCM key in this browser's IndexedDB.
- On later visits, the app verifies the remembered key against the cloud verification record before enabling sync.
- Use “Forget this device” to remove the locally stored key. This does not delete cloud or journal entries.
- Remembered keys are accessible to scripts running in this browser profile; use only on a device/browser profile you control and protect.


V4.6 changes
- Bidirectional sync now fetches all cloud rows in pages rather than relying on one response page.
- Deletion tombstones take precedence over stale copies, preventing deleted messages from reappearing on another device.
- Sync reports uploads, downloads, deletions and unchanged entries.
- Added Select mode, select-visible, copy-selected and bulk-delete actions. Bulk deletions create syncable tombstones.
- Existing IndexedDB stores and Supabase schema are retained; no SQL changes are required.


V4.7 message selection: press and hold a message for about half a second to enter selection mode. Once selected, tap/click messages to add or remove them. Use the selection bar to copy or delete selected messages; press Done to leave selection mode.


V5.0 FOUNDATION UPDATE
- Database upgrade is additive: existing entries, tombstones and remembered device keys are preserved.
- Added encrypted .pmjbackup export/import using a separate user-chosen password.
- Backups include entries, tombstones, local Trash, local edit history and the unfinished composer draft.
- Remembered non-extractable device CryptoKeys are intentionally not exported. Re-unlock cloud encryption after restoring if needed.
- Restore merges data; it does not wipe the current journal. Existing deletion records take precedence over backup copies.
- Added local draft preservation, edit history and Trash. Restoring a trashed message creates a new entry ID so old deletion records remain authoritative.
- Trash and edit history are currently device-local; they are included in encrypted backups but are not synchronised as separate features between devices.
- Cloud sync schema is unchanged; no Supabase SQL changes are required for this foundation update.


V5.2 changes:
- Settings button moved into its own title row so it remains visible on mobile.
- Automatic encrypted sync after unlock, on return/focus, when connection returns, and every 15 seconds while the page is visible.
- Manual Sync now remains available. Remembered devices remember the encryption key; V5.2 additionally performs the sync automatically.
- Automatic sync requires the journal page to be open and the device to be online. Background mobile browsers may pause timers; sync runs when you return to the app.


V5.3 changes:
- Added a Dates panel with jump-to-day navigation and an optional date-range filter.
- Added search-result counts and previous/next match navigation.
- Search terms are highlighted safely in message text (rendered as text nodes, not HTML).
- Date filtering and text search can be used together. Clearing the date filter restores the full date range.
- No database schema or Supabase changes. Existing IndexedDB stores, entries, tombstones and remembered keys are preserved.
