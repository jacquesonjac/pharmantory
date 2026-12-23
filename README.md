[pharmantory_readme.md](https://github.com/user-attachments/files/36242537/pharmantory_readme.md)
# PharmaNtory

**PharmaNtory** is a multi-pharmacy retail Point of Sale (POS) and FEFO (First-Expired, First-Out) inventory management platform built with **React**, **Vite**, and **Tailwind CSS**, denominated in Tanzanian Shillings (**TZS**).

## Core Features

- **Pharmacy Auth:** Supabase Auth email/password sign-in, confirmed-email registration, and email password recovery.
- **Role-Aware Controls (`Admin`, `Pharmacist`, `Cashier`):** The UI supports role-specific limits; current secure account provisioning creates an administrator only.
- **POS with FEFO Batch Allocation:** Search or scan barcodes, edit item quantities directly or with `+`/`-` buttons, allocate eligible stock by expiry, validate minimum prices and discount caps, and record payments across Cash (TZS), M-Pesa / Mobile Money, NHIF / Insurance, and POS Card.
- **Inventory & Batch Controls:** Search and edit stock records, allow missing batch numbers, quarantine or recall batches, reconcile stock takes, receive Goods Received Notes (GRNs), and dispatch inter-branch transfers.
- **POS Search:** Find in-stock products by brand, generic name, dosage, category, barcode, or NDC.
- **Shared Medicine Catalog:** Store shared medicine details separately from each pharmacy's stock batches and TZS pricing.
- **Expenses, Filtered History & Reports:** Log operating expenses, filter history (`Today`, `Weekly`, `Monthly`, `All`, or `Custom` date-to-date ranges), export JSON backups, and generate **Monthly** and **Annual** financial summaries.

## Project Structure

- `index.html` — HTML entry point and Tailwind setup.
- `src/main.jsx` — React application root mount.
- `src/App.jsx` — Main PharmaNtory React application.
- `vite.config.js` — Vite configuration (`base: "./"` for GitHub Pages and custom domains).
- `package.json` — Dependencies and npm scripts (`dev`, `build`, `preview`, `check`, `test`, `test:e2e`).
- `supabase/schema.sql` — Deprecated bootstrap notice; use versioned migrations.
- `supabase/migrations/` — Versioned database schema and access-control migrations.
- `.github/workflows/deploy.yml` — Automated GitHub Pages build and deploy workflow.
- `.github/workflows/ci.yml` — Unit, build, and browser smoke checks.
- `.github/workflows/encrypted-backup.yml` — Scheduled encrypted PostgreSQL backups.
- `.env.example` — Environment variables template.
- `LICENSE` — MIT License.

## Getting Started Locally

```bash
npm ci
npm run dev
```

## Supabase Setup

1. Create a Supabase project and copy its project URL and public anon key.
2. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env`. Never put a service-role key in a `VITE_` variable.
3. Apply the migrations to the linked project:

   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push
   ```

4. In Supabase Auth settings, set the Site URL and allowed redirect URLs to your local and production app URLs (including `https://pharmantory.nikae.net/`). Keep email confirmation enabled, set the minimum password length to 10, and configure production SMTP, CAPTCHA, rate limits, and admin MFA.
5. Run `npm run dev`. Registration creates a pharmacy and owner profile through a database trigger; the application reads and saves tenant data using authenticated Supabase requests.

The versioned migrations are the source of truth. `supabase/schema.sql` is a deprecated, inert notice because the old SQL Editor bootstrap did not include the required auth and tenant protections. Never expose the service-role key in the browser.

To load the shared medicine catalog, set `SUPABASE_SERVICE_ROLE_KEY` in `.env` and run `node scripts/import-openfda-catalog.js`. Use `node scripts/import-openfda-catalog.js --dry-run` to validate sample rows without writing to the database. The importer uses the service-role key only in Node.js. The FDA directory contains US product listings, which do not imply FDA approval or availability in Tanzania. See [openFDA NDC API](https://open.fda.gov/apis/drug/ndc/).

### Migrating existing browser data

Sign in to the new Supabase account, open **History**, then choose **Import this browser** to select and migrate a workspace stored by the earlier prototype. Import each pharmacy into its own confirmed Supabase account, or upload a previously exported JSON backup. Import removes embedded legacy user records and binds the data to the signed-in pharmacy. Confirmations warn before replacing existing cloud data; export and keep a separate backup before migration.

To build the production bundle:

```bash
npm run check
npm run test:e2e
npm run build
npm run preview
```

## Deployment Configuration

In GitHub repository **Settings → Secrets and variables → Actions**, configure:

- Repository variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (required by production deployment).
- Optional secret `VITE_SENTRY_DSN` to enable error monitoring. Error events omit user identity, request bodies, headers, and breadcrumbs.
- Secrets `SUPABASE_DB_URL` and `BACKUP_AGE_RECIPIENT` for scheduled database backups.

The backup workflow exports the application `public` schema, validates the archive, encrypts it with `age`, and retains the encrypted artifact for 90 days. Generate and keep the age private identity outside GitHub; it is required to decrypt backups. This supplementary artifact does not contain Supabase-managed Auth identities and is not a standalone full-project restore. Enable Supabase platform backups/PITR and use those for full recovery; the public-schema artifact can support an isolated data recovery only after restoring compatible Auth identities.

Never commit `.env`, database connection strings, service-role credentials, or the backup decryption key.

To verify an artifact, download it and inspect the archive after decryption:

```bash
age --decrypt --identity /secure/path/backup-identity.txt pharmantory-RUN_ID.dump.age > pharmantory.dump
pg_restore --list pharmantory.dump
```

For full recovery, rehearse Supabase's managed backup/PITR restore into a separate project, then verify Auth users, RLS, and application records. Do not restore over production as a test. Record and periodically rehearse the recovery procedure.

## Production Readiness Boundaries

- This release uses Supabase Auth and RLS tenant isolation; workspace snapshots are saved with revision checks to detect concurrent edits. There is no offline write queue.
- Current registration provisions one pharmacy administrator. Staff invitations/role provisioning are not implemented; do not grant staff roles directly until a trusted invitation flow exists.
- POS checkout and stock allocation still run in the browser and are saved as a workspace snapshot, not as a database transaction against normalized inventory rows. Do not use this version for live dispensing or financial records until checkout, FEFO allocation, discount authorization, and audit trails are moved into transactional server-side operations and verified.
- GitHub Pages cannot set all desired HTTP response security headers. For a regulated deployment, place the app behind a host/CDN that can enforce a strict CSP, HSTS, and frame protections, and complete a security/privacy review.
- Configure Supabase backups, SMTP, signup protections, monitoring retention, and recovery procedures in the respective services before inviting real users.

## Deployment (GitHub Pages & Custom Domain)

1. Configure the deployment variables described above.
2. In GitHub, go to **Settings → Pages** and select **GitHub Actions** as the source.
3. Push to `main`; CI builds and deploys the static frontend.
4. Configure `pharmantory.nikae.net` as this repository's custom domain in **Settings → Pages**. Add a DNS `CNAME` record for `pharmantory` pointing to `jacquesonjac.github.io`; keep the apex `nikae.net` pointed at the portfolio hub. Enable **Enforce HTTPS** after GitHub provisions the certificate. Use a CDN/reverse proxy if you need security response headers.
