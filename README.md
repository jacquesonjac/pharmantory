[pharmantory_readme.md](https://github.com/user-attachments/files/36242537/pharmantory_readme.md)
# PharmaNtory

**PharmaNtory** is a multi-pharmacy retail Point of Sale (POS) and FEFO (First-Expired, First-Out) inventory management platform built with **React**, **Vite**, and **Tailwind CSS**, denominated in Tanzanian Shillings (**TZS**).

## Core Features

- **Multi-Pharmacy Workspaces & Auth:** Sign in with username and password (with automatic pharmacy routing), register new pharmacies via **Sign Up**, and reset forgotten passwords.
- **Role-Based Access (`Admin`, `Pharmacist`, `Cashier`):** Controls access to settings, pricing/discount caps, inventory management, transfers, expenses, and reporting.
- **POS with FEFO Batch Allocation:** Search or scan barcodes, edit item quantities directly or with `+`/`-` buttons, enforce minimum sale prices and role-based discount caps, and record sales across Cash (TZS), M-Pesa / Mobile Money, NHIF / Insurance, and POS Card.
- **Inventory & Batch Controls:** Quarantine or recall batches from dispensing, run physical stock takes with variance reconciliation, receive Goods Received Notes (GRNs), and dispatch inter-branch transfers.
- **Expenses, Filtered History & Reports:** Log operating expenses, filter history (`Today`, `Weekly`, `Monthly`, `All`, or `Custom` date-to-date ranges), export JSON backups, and generate **Monthly** and **Annual** financial summaries.

## Project Structure

- `index.html` — HTML entry point and Tailwind setup.
- `src/main.jsx` — React application root mount.
- `src/App.jsx` — Main PharmaNtory React application.
- `vite.config.js` — Vite configuration (`base: "./"` for GitHub Pages and custom domains).
- `package.json` — Dependencies and npm scripts (`dev`, `build`, `preview`, `server`).
- `supabase/schema.sql` — PostgreSQL / Supabase relational database schema.
- `server/index.js` — Starter Node HTTP sync and API server.
- `.github/workflows/deploy.yml` — Automated GitHub Pages build and deploy workflow.
- `public/CNAME` — Custom domain configuration.
- `.env.example` — Environment variables template.
- `LICENSE` — MIT License.

## Getting Started Locally

```bash
npm install
npm run dev
```

To build the production bundle:

```bash
npm run build
npm run preview
```

## Deployment (GitHub Pages & Custom Domain)

1. Push your project files to the `main` branch of your GitHub repository.
2. In your repository on GitHub, go to **Settings → Pages** and select **GitHub Actions** as the source.
3. To use a custom domain, update `public/CNAME` with your domain name and configure your DNS `CNAME` or `A` records.
