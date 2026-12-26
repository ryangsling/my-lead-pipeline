# Lone Star Septic demo

The five static pages in `demo/` use local artwork and no external dependencies at build time. The walkthrough is at `/owners/`. Service text, prices and hours live in `demo/build.mjs`. Keep these aligned with the sample data in `scripts/seed-lone-star.ts`.

## Local check

Use only the migrated local PostgreSQL database named `hub_demo` and the Hub’s local test settings. Run `pnpm exec tsx scripts/seed-lone-star.ts` from the repository root with those settings exported. Repeating the seed adds missing embed and assistant records and preserves existing services and settings. Older workspaces should have Repair estimate visit set to the estimate visit kind.

1. Start the Hub with `pnpm dev` at http://localhost:3000.
2. In another terminal run `node demo/build.mjs` and `python3 -m http.server 8788 --bind 127.0.0.1 --directory demo/dist`. Visit http://127.0.0.1:8788/owners/ for the script. A manual submission can write to the local Hub. Use fictional details only.
3. For an automated dry run use `node demo/check.mjs` with the local Hub running. Set CHROMIUM_PATH to the system Chromium executable if needed. This starts its own loopback site, applies the generated frame policy, loads both public Hub pages, intercepts chat, slots and bookings and saves full-page PNGs in /tmp. It requires the repo's Playwright dependencies.

## Cloudflare Pages settings for later review

Use root directory `demo`, build command `node build.mjs`, output directory `dist` and Node 22 or newer. Set DEMO_HUB_ORIGIN to the bare HTTPS origin of an isolated demo Hub without a path or trailing slash. It is public. No credentials belong in this build. Cloudflare builds reject loopback and missing origins. Publish only the generated dist directory if separately authorized.

The Hub must allow framing of /chat/lone-star-septic and /book/lone-star-septic from the site. Both use the Hub's own origin for API requests. Check the public pages, framing policy, workspace restrictions, example prices and notification isolation before public use. Noindex is not access control. Keep the phone button disabled pending separate authorization and number verification.
