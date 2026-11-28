PERSONAL MESSAGE JOURNAL — FIRST VERSION

WHAT THIS VERSION DOES
- A simple message-style journal with no sender name.
- Adds the date and time automatically when you send an entry.
- Keeps entries on this browser/device using IndexedDB.
- Entries remain after closing and reopening the app.
- Search, edit and delete entries.
- Copy all entries in plain text.
- Copy entries for one selected date or an inclusive date range.
- Export all entries as a .txt file.
- Groups copied entries by day. Each day's heading is:
  dd-mm-yyyy
  Wednesday, November 2026

IMPORTANT LIMITATION
This first version stores entries only in the browser/device where they are created.
It does NOT yet synchronise between your phone and computer. We will add secure cloud
sync in a later stage, after the basic app has been tested.

HOW TO RUN ON YOUR COMPUTER
1. Extract this ZIP into a folder.
2. Open that folder in File Explorer.
3. The app needs to be served from localhost for reliable PWA/offline behaviour.
   If you have Python installed:
   - Open a terminal in this folder.
   - Run: python -m http.server 8000
   - Open: http://localhost:8000
4. Keep the terminal window open while using the local app.

For a quick test, opening index.html directly may work for basic use, but service-worker
offline support and installation require localhost or HTTPS.

DATA AND BACKUPS
- Entries are stored in this browser's local IndexedDB.
- Clearing browser site data can delete the journal.
- Use Export (down-arrow) regularly to save a text backup.
- Do not use this first version for sensitive information until cloud sync, authentication,
  and backup/restore have been implemented and tested.

NEXT DEVELOPMENT STAGE
1. Test message entry, timestamps, copy-all formatting and persistence.
2. Add a proper icon and install flow.
3. Add secure account-based cloud synchronisation so the same journal appears on Android
   and desktop.


VERSION 3 UPDATE
- Adds a "Copy today" button.
- Copied entries now appear on one line each: HH:MM:SS followed by the entry text.
- Date heading format is:
  dd-mm-yyyy
  Month YYYY Weekday
- Includes 192x192 and 512x512 PNG app icons and an updated PWA manifest.
- Upload the CONTENTS of this folder to the ROOT of the existing GitHub Pages
  repository, replacing files when prompted. Keep the repository and URL unchanged.
- Existing journal entries remain in each browser's local IndexedDB storage.
  This update does not upload, erase, or synchronise journal entries.
