# Changelog

## [1.0.0] - 2026-12-18
### Added
- Built full-stack **ChasePacket** application (`src/server.js`, `src/routes/api.js`, `src/db/database.js`, `src/services/*`, `src/lib/*`).
- Built responsive Landing Page (`/`, `public/landing.html`), Workspace Dashboard (`/app`, `public/app.html`), Zero-Login Client Portal (`/p/:token`, `public/portal.html`), and Documentation/Legal pages (`/docs`, `/privacy`, `/terms`).
- Added automated test suite (`tests/chasepacket.test.js`) with 3 integration & security regression suites.

### Security & Quality Fixes (Post-Audit)
- Hardened `getClientIp` (`trustProxy` default `false`) and added global per-packet PIN rate limiting.
- Added magic-byte file content inspection and orphaned upload cleanup on file replacement / packet deletion.
- Locked `approved` items and `completed` packets from portal tampering; blocked `draft` portal access.
- Fixed empty `FormData` file part handling on `expiring_doc` date-only updates, calendar date validation, and numeric `payment_amount_cents` validation.
- Aligned frontend modals, custom template creation/deletion, and documentation with verified implementation.

## [0.1.0] - 2026-12-18
### Added
- Completed market research across 10 B2B SaaS opportunities in `RESEARCH.md` with web citations and explicit facts vs assumptions.
- Authored `PRODUCT_SPEC.md`, `ARCHITECTURE.md`, `REVENUE_MODEL.md`, `MARKETING_PLAN.md`, `SECURITY_AUDIT.md`, and `PROJECT_STATUS.md`.
