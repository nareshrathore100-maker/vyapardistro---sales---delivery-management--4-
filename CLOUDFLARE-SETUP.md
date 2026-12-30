# Monika ERP on Cloudflare - Setup (Phase 1)

Your existing code stays the same. The files in `cf/` replace only the Node-only parts
(SQLite, file storage, WebSocket, SMTP email) when building for Cloudflare.
`npm run dev` on your PC keeps working exactly as before.

## Files in this kit (copy into C:\monika-erp)
- cf/worker.ts           - Cloudflare entry point + Durable Object that runs your Express server
- cf/sqlite.ts           - node:sqlite replacement (Durable Object SQLite)
- cf/fs.ts               - file storage replacement (uploads/KYC/invoices kept permanently)
- cf/ws.ts               - WebSocket (team chat) replacement
- cf/nodemailer.ts       - email via your Google Apps Script (Gmail)
- cf/stubs/*             - small placeholders for vite and dotenv
- wrangler.jsonc         - Cloudflare configuration (Worker name: erp)
- apps-script-email.gs   - new Apps Script email code

## Live URL
https://erp.monika-industries.workers.dev

## Diagnostics page (after deploy)
https://erp.monika-industries.workers.dev/__cf/diag?key=YOUR_DIAG_KEY

## Known Phase-1 limits (to be done in Phase 2)
- Uploaded files are stored in Durable Object storage (not yet R2). R2 + 9 GB alert + delete button = Phase 2.
- Backups are saved as JSON files; "Restore backup" will not work yet.
- Each data group (e.g. all orders) must stay under ~2 MB; diag page shows current sizes.
- Transaction rollback is not exact (each request is saved atomically by Cloudflare).
