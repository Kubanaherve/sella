# Copilot Instructions for Sella Repository

## Build, Test, and Lint Commands

- **Development server:**
  - `npm run dev` — Start Vite dev server (web)
- **Build:**
  - `npm run build` — Production build (web)
  - `npm run build:dev` — Development build
- **Preview:**
  - `npm run preview` — Preview built app
- **Lint:**
  - `npm run lint` — Run ESLint
- **Typecheck:**
  - `npm run typecheck` — TypeScript type checking
- **Test:**
  - `npm test` — Run all tests with Vitest
  - `npm run test:watch` — Watch mode
  - `npm run test:rls` — RLS matrix tests
  - **Single test:** Use `vitest path/to/file.test.ts` or `npm run test -- path/to/file.test.ts`
- **Backend activation:**
  - `npm run backend:activate` — Activates Supabase backend (see scripts/activate-backend.sh)
- **Assets:**
  - `npm run assets:icons` — Generate all platform icons from the official mark
  - `npm run assets:generate` — Generate icons and Capacitor splash helpers

## High-Level Architecture

- **Multi-Platform:**
  - Web PWA (Vite, React, IndexedDB/Dexie)
  - Desktop (Electron shell, see desktop/main.cjs)
  - Mobile (Capacitor for Android/iOS)
- **Backend:**
  - Supabase for authentication, data, and edge functions
  - Dedicated scripts for backend activation and local DB security checks
- **Branding:**
  - Official Sella brand assets in `public/brand/` (see README.md there)
  - Asset generation scripts for icons and splash screens
- **Testing:**
  - Tests are isolated from real backends and credentials (see src/test/setup.ts)
  - No network or secret leakage in tests

## Key Conventions

- **Environment Safety:**
  - Never run tests with production Supabase credentials or project refs
  - Test setup forcibly deletes/empties all backend-related env vars
- **Backend Activation:**
  - Only apply production migrations on fresh Supabase projects
  - Use `scripts/security/local-db.sh` for local DB checks (never connects to Supabase)
- **Asset Generation:**
  - All platform icons are generated from the official Sella mark using scripts
- **Language/Locale:**
  - Full bilingual support (Kinyarwanda & English)
  - Accept-Language header is set on all fetch requests
- **Desktop:**
  - Electron app provides native window only; UI logic stays in Vite app
  - Single-instance lock for desktop shell

---

If you need to run a single test, use `vitest path/to/file.test.ts` or `npm run test -- path/to/file.test.ts`.

For backend or security checks, see scripts in `scripts/` and `scripts/security/`.

---

Would you like to configure any MCP servers (e.g., Playwright for E2E, Supabase for cloud backend, or others) for this project?
