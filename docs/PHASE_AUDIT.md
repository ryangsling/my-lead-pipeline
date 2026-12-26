# Phases 1–5 verification

Scope covers the current Git working tree including new untracked source files, the draft PRD and subsequent user decisions. External services were mocked. No account, deployment, domain, number, billing balance, live dispatch rule or real voice was verified. The current instructions keep Vapi and defer real provisioning.

## Decision audit and corrections

| Decision | Evidence and verdict |
| --- | --- |
| Fictional Grapevine demo | `scripts/seed-lone-star.ts:14–17,28–31` and `demo/build.mjs:53–63` set the location, service area and demo labels. No customer endorsements. |
| Calm male voice | `worker/agent.py:31–48` directs calm speech. `scripts/seed-lone-star.ts:43–46` selects Cartesia then Deepgram Apollo. Listen to both before accepting tone and identity. |
| Ordered chains | `src/components/livekit-settings.tsx:70–101` orders and toggles entries. `src/lib/livekit/config.ts:32–42` filters snapshots. `worker/providers.py:4–16` creates three fallback adapters. The previous LLM choices shared one vendor. The fresh seed now adds xAI between two OpenAI entries at `scripts/seed-lone-star.ts:42`. All use LiveKit Inference, so a project-wide outage can still affect every provider. |
| Excluded model family | Removed the three model references and paired providers at `tests/fixtures/vapi/end-of-call-report.json:71–72,87–88,99–100`. Replaced the old negative check at pre-edit `src/lib/livekit/options.ts:10` with explicit validation in `src/lib/livekit/options.ts:31–36` and `src/lib/model-policy.ts:2–5`. Also checked chat settings and runtime at `src/lib/chat/providers.ts:18,48` and `src/lib/chat/model.ts:20`, assistant edits at `src/lib/agent/store.ts:17`, integration settings at `src/lib/integrations/service.ts:16–18` and probes at `src/lib/integrations/testers.ts:53`. Unreviewed aliases may need new supported IDs. Runtime vendor routing must be verified separately. |
| Transfer and urgent handling | `src/lib/db/schema.ts:43` defaults off. `worker/agent.py:46–53` and `worker/flow.py:6–12,26–36` support urgent callbacks. LiveKit has no live transfer tool. |
| Recording | `scripts/seed-lone-star.ts:40` enables demo notice. `src/lib/livekit/options.ts:22–25,49–51` defaults off and requires policy approval. `worker/agent.py:31–36,297–319` and `src/app/api/livekit/recording/route.ts:13–30` gate upload. The SDK may capture before the spoken notice. Affirmative opt-in is unsupported. Keep recording disabled if required. Hub erasure covers local audio, transcript and receipts. Provider copies require separate deletion. |
| Hosting | `vercel.json:2`, `worker/Dockerfile:1–10`, `worker/agent.py:269`, `demo/build.mjs:5–9,73–79` and `docs/LIVEKIT.md:9` describe Vercel, LiveKit Cloud and Cloudflare Pages. Hosting intent only. |
| Tenant scope, prices and coverage | `src/app/api/livekit/token/route.ts:31–41` binds the call to the workspace. `worker/hub.py:11–27` checks room metadata. Moved tank-specific pricing factors out of the generic worker into `scripts/seed-lone-star.ts:40` and `src/components/livekit-settings.tsx:55–57`. Chat uses workspace hours, ZIPs and active services at `src/lib/chat/session.ts:95–109`. Seed service prices at `scripts/seed-lone-star.ts:52–54` match `demo/build.mjs:13,20,27,36`. Static demo copy is a build-time snapshot. Update it and rebuild when changing prices, hours or coverage. |
| Dashboard and costs | Added per-call receipt names and times at `src/components/livekit-call.tsx:12–26` and linked the delivery log at `src/app/w/[slug]/agent/livekit/page.tsx:25`. Fresh demo alert at `scripts/seed-lone-star.ts:15` is $4. The $5 reservation cap in the demo is an estimate enforced at admission, with a five-minute worker timeout. Set actual rates or costs remain unpriced. The alert is in the dashboard only. |
| Vapi and owner notifications | No Vapi runtime files changed. The draft at line 17 asks for email and address in alerts. `AGENTS.md:81` and `src/lib/notifications/format.ts:17–32` limit outbound fields. Keep personal details in the signed-in Hub. See `src/app/w/[slug]/conversations/[id]/page.tsx:34–42,66` for job details and the contact link. |

Existing workspaces preserve saved settings. Check the ordered model list, pricing factors, budget, alert, retention, additional notice and assistant knowledge manually on any previously seeded workspace. The seed intentionally avoids overwriting customized rows. Model IDs describe configuration, not guaranteed access or latency.

## Scan findings by file and line

The scan checked repository text from Git tracked and non-ignored untracked files for credential assignments, URL authentication, common token and private-key formats, quoted high-entropy strings, the excluded family and unfinished code. It excluded dependency installations, generated output, images and Git history. No apparent live secrets were found. This is a heuristic result. The CI history scan in `.github/workflows/secrets.yml:1–14` still needs a real GitHub run. Values are intentionally omitted.

| File | Lines | Classification |
| --- | --- | --- |
| `docker-compose.yml` | 8 | Disposable local database credential. Compose port now restricted to loopback at docker-compose.yml:5 |
| `docs/HANDOFF.md` | 79 | Documentation example or authentication terminology |
| `docs/REVIEW-2026-11-20.md` | 55 | Documentation example or authentication terminology |
| `docs/vapi-contract.md` | 28, 32, 59, 130 | Documentation example or authentication terminology |
| `package-lock.json` | 3437, 5723, 9839, 11117 | Dependency metadata |
| `src/app/api/livekit/token/route.ts` | 24 | Database bucket or resource key, no credential |
| `src/lib/livekit/budget.ts` | 23 | Database bucket or resource key, no credential |
| `src/lib/vapi/sync.ts` | 227 | Database bucket or resource key, no credential |
| `tests/int/chat.test.ts` | 22, 23, 125 | Test fixture or mock authentication data |
| `tests/int/durable-vapi-delivery.test.ts` | 115, 116 | Test fixture or mock authentication data |
| `tests/int/helpers/world.ts` | 42, 128 | Test fixture or mock authentication data |
| `tests/int/integrations.test.ts` | 55, 58, 64, 65, 72, 76, 80, 84, 94, 99, 100, 111 | Test fixture or mock authentication data |
| `tests/int/migrations.test.ts` | 93, 94, 137 | Test fixture or mock authentication data |
| `tests/int/notifications.test.ts` | 43, 44, 65, 77 | Test fixture or mock authentication data |
| `tests/int/phone-numbers.test.ts` | 106 | Test fixture or mock authentication data |
| `tests/int/public-api.test.ts` | 166, 296, 320 | Test fixture or mock authentication data |
| `tests/int/retention.test.ts` | 67, 93, 101, 183 | Test fixture or mock authentication data |
| `tests/int/tenant-isolation.test.ts` | 55, 67, 69, 77, 136, 138, 144, 146 | Test fixture or mock authentication data |
| `tests/int/tools.test.ts` | 317 | Test fixture or mock authentication data |
| `tests/int/vapi-sync.test.ts` | 188, 268 | Test fixture or mock authentication data |
| `tests/test-env.ts` | 4, 6, 9, 10 | Local test database URL and fixed mock environment |
| `tests/unit/__snapshots__/assistant-config.test.ts.snap` | 65 | Test fixture or mock authentication data |
| `tests/unit/assistant-config.test.ts` | 54 | Test fixture or mock authentication data |
| `tests/unit/testers.test.ts` | 26, 31, 42, 47, 52, 63, 68, 78, 83, 90, 98, 103 | Test fixture or mock authentication data |
| `vitest.int.config.ts` | 7 | Disposable local database credential. Compose port now restricted to loopback at docker-compose.yml:5 |
| `worker/tests/test_fallback.py` | 84 | False positive in a Python test function name |

## Unfinished work and placeholder scan

No TODO, FIXME, unimplemented or standalone stub marker was found in the new worker, LiveKit routes, settings, components or demo. Broader searches for draft, pending, placeholder, mock and stub substrings identified these lines.

| File | Lines | Classification |
| --- | --- | --- |
| `worker/agent.py` | 141, 169 | Pending confirmation state |
| `worker/flow.py` | 17, 34, 36, 39 | Pending confirmation state |
| `worker/tests/test_fallback.py` | 2, 49, 51, 57, 61, 68, 69 | Test doubles, test data or draft verification |
| `worker/tests/test_flow.py` | 2, 20, 23, 25 | Test doubles, test data or draft verification |
| `worker/tests/test_worker.py` | 50, 99, 108, 117, 118, 119, 120, 124, 127 | Test doubles, test data or draft verification |
| `demo/build.mjs` | 51, 52, 58 | Owner walkthrough and disabled demo phone number |
| `demo/check.mjs` | 33, 62 | Test doubles, test data or draft verification |
| `src/app/api/livekit/tools/route.ts` | 65, 69, 71 | Pending reservation double-booking guard |
| `src/app/w/[slug]/agent/livekit/page.tsx` | 31 | Draft number status |
| `src/components/livekit-settings.tsx` | 83, 85, 104, 105, 107, 108, 119 | Form hints and intentionally local phone and dispatch settings |
| `tests/int/livekit.test.ts` | 32, 38, 39, 40, 41, 45, 47, 78, 80, 88, 122, 131, 221, 222, 268, 274, 275 | Test doubles, test data or draft verification |
| `tests/e2e/livekit.spec.ts` | 8, 34 | Test doubles, test data or draft verification |

## Additional security and verification notes

A mock MFA enrollment showed Next development logs could include previous server-action state. The client now sends only form data at `src/app/mfa/verify.tsx:9–13`. The server accepts one form at `src/app/mfa/actions.ts:6`. Development logging is disabled at `next.config.ts:4–5` to keep OAuth callbacks and signed links out of local request logs. Check equivalent redaction in hosting and observability before connecting accounts. No real QR codes or account credentials were used.

## First real browser call

Do this only after separate authorization. Use a dedicated test project and calendar. Never paste secrets in chat, commit them, pass them in URLs or include enrollment QR codes in screenshots. Keep tracing disabled. Store server values privately on each host.

| Variable or field | Source and destination |
| --- | --- |
| LIVEKIT_URL | LiveKit Cloud → selected project → project URL beginning with wss. Set on Hub and worker. |
| LIVEKIT_API_KEY and LIVEKIT_API_SECRET | Settings → API keys → create one pair in the same project. Save the secret at creation. Both services need the matching pair. |
| HUB_VOICE_SECRET | Generate 32 independent random bytes as 64 hex characters in a password manager. Set the identical value on Hub and worker. The Bash command in [LiveKit setup](LIVEKIT.md) exports it without displaying it. |
| HUB_URL | Worker only. Use http://127.0.0.1:3000 on the same machine, or the reachable HTTPS origin of the Vercel Hub. No trailing slash or path. |
| APP_URL | Hub only. Browser-facing Hub origin such as http://localhost:3000 locally. Use this exact origin for OAuth registration. |
| DATABASE_URL and MIGRATE_DATABASE_URL | Isolated test Postgres connection settings. Use the runtime connection for the Hub and direct migration connection only for approved schema setup. The demo seed explicitly requires local hub_demo. Never point it at a hosted database. |
| SUPABASE_URL and SUPABASE_ANON_KEY | Test Supabase project settings → API URL and anon key. Keep public signup disabled. Invite test admins and enable TOTP. |
| ADMIN_EMAILS | Comma-separated authorized Supabase admin email addresses for the Hub. |
| ENCRYPTION_KEY | Generate a separate random 32-byte value encoded as base64 for a fresh Hub. Keep the existing encryption key for a populated Hub. |
| CRON_SECRET | Independently generated random value for scheduler authentication, at least 32 random bytes recommended. Configure the same value in the Hub and authenticated scheduler. |
| GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET | Google Cloud Console → Calendar API enabled → OAuth web application. Register APP_URL followed by /api/google/oauth/callback. Set both on Hub. Connect the test calendar through Booking. |
| Telegram botToken and chatId | Obtain a dedicated test bot token from BotFather and select the intended private test chat in Hub Integrations. |
| Resend apiKey and from | Resend API keys → sending access, plus a verified sender address. Enter these in Hub Integrations. Configure a controlled test recipient in Notifications. |
| DEMO_HUB_ORIGIN | Only for building the separate demo site. Use the HTTPS Hub origin. No secret goes in Cloudflare Pages output. |

1. Verify the LiveKit project owner, credit expiry, billing account, provider access and actual spend controls. The browser call uses LiveKit Inference. No separate direct provider keys or phone number are needed. Do not claim credits or buy anything as part of setup.
2. Prepare the isolated Hub per [local setup](LIVEKIT.md). For a fresh local hub_demo with both database URLs verified, run `pnpm db:migrate` then `pnpm exec tsx scripts/seed-lone-star.ts`. A remote test workspace must be configured separately. Start `pnpm dev`. Complete MFA. Verify the browser cannot access admin APIs with only a password.
3. Confirm Lone Star Septic, America/Chicago, ZIP 76051, Monday–Saturday 07:00–18:00, Sunday closed, 4 hours’ notice, 30-day window, 30-minute buffers and slot steps. Review $450 pumping, $250 inspection, $150 estimate visit, all starting prices. Set the scope to fictional callers only. Verify calendar authorization, test destinations, urgent escalation routing and notification delivery before placing the call.
4. In Agent → LiveKit, check all three model chains, actual unit rates, daily threshold and reservation cap. Verify transfer is off. For this demo approve the notice, storage and retention only if lawful and all participants agree. Keep recording off for clients and where prior affirmative consent is required. Stop if the recording test cannot meet these requirements.
5. In a second terminal with worker settings exported, run `cd worker`, `uv sync --locked`, `uv run --locked python agent.py download-files`, then `uv run --locked python agent.py dev`. Verify the hub-voice worker registers with the same project. Use a headset and open `/w/lone-star-septic/agent/livekit`. Choose **Test LiveKit in browser** and allow microphone access.
6. Listen for a calm male voice identifying the business and AI and giving the recording notice. Ask for pumping in Grapevine 76051 tomorrow and the price. Expect a starting estimate with owner confirmation based on size, access and condition. Ask for real openings, select a time and supply synthetic name, phone, address, problem and optional test email. Interrupt a normal reply. Correct one detail during readback. No appointment should exist until a fresh readback and explicit yes.
7. Pass only if there is one calendar event, one reference, one alert per subscribed channel, correct local time and details, a transcript, summary, disposition, tool list, heartbeat, provider usage and priced cost. Check signed playback, link expiry and deletion. Check the external copy separately.
8. Complete the [remaining acceptance scenarios and recovery checks](FIRST_CLIENT.md) including after hours, no openings, outside coverage, urgent and human requests, retries, recording off and each provider fallback. Measure tool latency over a representative sample against p95 below 1.5 seconds. Preserve Vapi until real verification is complete.
