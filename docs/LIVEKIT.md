# LiveKit browser test calls

See the [first-client runbook](FIRST_CLIENT.md) for MFA, spending and privacy controls alongside Vapi. Use synthetic caller
details, a test calendar and test notification destinations. The worker has no
live transfer capability. Phone provisioning and deployment are out of scope.

The intended hosting split is Vercel for the Hub, LiveKit Cloud for the worker and Cloudflare Pages for the static demo. Keep each secret in the service that uses it.

## Credentials

In [LiveKit Cloud](https://cloud.livekit.io/) select the intended project.
Copy the WebSocket project URL from project settings. Open Settings → API keys
and generate a key pair for testing. Save the secret when it is shown.
Keep these three values in server-side environment settings for both processes.

| Variable | Value |
| --- | --- |
| LIVEKIT_URL | Project URL beginning with `wss://` |
| LIVEKIT_API_KEY | API key from that project |
| LIVEKIT_API_SECRET | Matching API secret |
| HUB_VOICE_SECRET | Separate shared signing key for both processes |
| HUB_URL | Worker only. Hub origin with no path or trailing slash |

For local development in the same Bash shell, generate the signing key without
printing it using `export HUB_VOICE_SECRET="$(openssl rand -hex 32)"` with shell
tracing off. Start both processes from that environment. For separate secret
stores, generate one 64-character random hex value in a password manager and
use that same value in each store. Never use a browser-visible variable.
A local worker can use `http://127.0.0.1:3000` when it shares the Hub host.
A remote worker needs the reachable HTTPS Hub origin, for example
`https://hub.example.com`. Do not append `/api/livekit`.

## Local setup

1. Use the normal Hub development environment with Node 24, pnpm and local
   Postgres. Run `docker compose up -d postgres`. On a fresh volume run
   `docker compose exec -T postgres createdb -U postgres hub_demo`.
   Set both DATABASE_URL and MIGRATE_DATABASE_URL to this local hub_demo
   database on port 54322. Confirm both targets before migrating. The Compose
   data directory is temporary. Keep integration tests on agenthub_test.
2. From the repository root run `pnpm install --frozen-lockfile`, `pnpm db:migrate`
   and `pnpm exec tsx scripts/seed-lone-star.ts` with the Hub environment
   exported. The seed creates a missing workspace and fills missing demo controls on reruns. Its slug is
   lone-star-septic. For an existing workspace use Agent → LiveKit settings and status
   to enable browser calls and save the provider order.
3. Configure Supabase admin access and connect a dedicated test Google Calendar
   in Booking for real availability. Without a calendar the Hub cannot offer
   times. Use the workspace settings and Booking page to edit coverage, service
   names, starting prices and hours. The owner confirms final prices.
4. Configure the server variables above. In Notifications subscribe test
   destinations to new bookings, captured leads, calls without bookings and
   urgent callbacks. Set a separate escalation destination. Configure the
   existing authenticated sweep for delayed retries and escalation.
5. Run `pnpm dev` and follow [worker setup](../worker/README.md). Before a real
   call verify project ownership, usage limits, model access, recording settings
   and retention. The demo requests LiveKit audio recording with notice.
   Recording defaults off for other workspaces. Review the two storage
   locations described below before enabling it.
6. Sign in, open `/w/lone-star-septic/agent`, select **Test LiveKit in browser**
   and allow microphone access. Verify a calm male voice, the AI and recording
   notice, then ask for pumping availability tomorrow in Grapevine, ZIP 76051.
   Compare with the calendar in America/Chicago. Check mute and end call. Verify
   actual audio capture in LiveKit before relying on it.
7. Pick an offered time, correct one detail during readback, then confirm a
   fresh readback with a clear yes. Check one calendar event, reference,
   transcript, summary, disposition and owner alert. In separate calls check
   an unsupported ZIP, a human request and a simulated emergency. Verify a lead
   for the first and an immediate urgent callback alert for the latter two.
   Never use real emergency services in a demo.

## Call behavior

The signed tools endpoint accepts `check_availability`, `book_appointment`,
`capture_lead` and `notify_urgent`. The worker reads back the returned slot and
contact details before it arms a single confirmation. Only an explicit affirmative
on the next caller turn unlocks booking. The Hub trusts the authenticated worker
to attest to this and rechecks the service area, offered slot and calendar.
The shared urgent tool records a request and attempts delivery immediately.
Safety advice and collecting the phone number depend on the conversation model.

On normal worker shutdown, signed POST `/api/livekit/end` saves user and
assistant messages, duration, a template summary and the Hub-derived outcome.
It queues the existing owner notifications atomically. Duplicate end reports
do not repeat the transcript or alerts. Reports are accepted for 24 hours even
after the tool window closes. An abrupt worker loss or exhausted network retries
can lose the final report. There is no durable worker outbox.

## Contract and limits

The Hub issues a two-minute, single-room join token with microphone publishing
and a named hub-voice dispatch. Five tokens per workspace per minute are allowed.
Issuance creates a web_voice conversation even if the browser fails to connect.
The worker checks the room against job metadata. Signed POSTs to
`/api/livekit/config` and `/api/livekit/tools` bind the workspace and call to
that active workspace's conversation for 15 minutes. This window does not end
the room. The signature is hex HMAC-SHA256 over Unix seconds, method, pathname
and raw JSON separated by newlines. Clocks must agree within 60 seconds.

The worker retries once with the same function call ID. A unique receipt
serializes concurrent deliveries and caches the spoken and structured response.
Conflicting arguments return 409. The shared runner writes offers independently
of the receipt transaction. Call-scoped locks serialize mutations and finalization. A pending or completed
reservation blocks a second booking for this call even under a different tool ID.
A crash before receipt commit can leave extra short-lived offers or prevent
replay of the original confirmation.

Each session loads an ordered speech, language and synthesis chain from Postgres.
These use LiveKit Inference and SDK fallback adapters. The fresh demo seed orders GPT-4.1 mini, Grok 4.1 Fast non-reasoning, then GPT-4.1. An outage or quota exhaustion across the LiveKit project
can affect all entries. Independent provider credentials and live failover verification are pending. Missing or invalid
configuration prevents startup. No cached workspace fallback is used.

## Dashboard

Open `/w/<slug>/agent/livekit` as an admin. The three ordered chains accept
up to five entries each, with at least one enabled per layer. Use model IDs
supported by LiveKit Inference and a matching voice ID for each synthesis entry.
Validation checks identifier shape and duplicate entries. It cannot verify
model availability or entitlement offline. Each new token snapshots the current
configuration and prices. Disabling the agent stops issuance of new tokens.

Phone and dispatch settings are drafts only. Enter both an international
number in E.164 format and a rule name, or leave both empty. The screen previews
a fixed agent target and individual rooms. No carrier or dispatch APIs run.

Refresh to see the latest measurements. Signed heartbeats arrive every 30 seconds
during the active tool window. A gap of 90 seconds can mean idle or offline.
Provider health reflects SDK observations in the last 20 calls. It is not a
credit check. Failed signed reports and authenticated provider failure events
are visible on this page. The optional webhook endpoint is
`/api/livekit/webhook?workspaceId=<uuid>`. It verifies LiveKit signatures and
room ownership before storing a sanitized receipt. Unverified requests and
network failures that never reach the Hub cannot be attributed to a workspace.

### Costs

Set blended rates per workspace in USD. Call cost is session minutes times
the session rate plus STT audio minutes, LLM input and output tokens per million
and TTS characters per thousand at their respective rates. Phone minutes are
zero for web calls. The result is an estimate before credits and excludes
storage, egress, rounding and other fees. Missing usage or a missing applicable
rate leaves the call unpriced. Recent calls link to the per-model breakdown.
The dashboard compares priced calls ending on the workspace's local day with
the daily threshold. This is a dashboard warning, with no outbound billing
notification or billing reconciliation. The separate daily admission budget is described in the runbook.

### Recording lifecycle

After a normal end report and spoken notice, the worker can upload the SDK's
Ogg file (up to 3,000,000 bytes) using a separate signed POST. The Hub encrypts
its copy in Postgres. Open the conversation and choose Play recording to mint
a two-minute, admin-only link. Refresh the link for seeking after expiry.
Delete Hub copy clears the ciphertext, invalidates playback and blocks replayed
uploads. Conversation erasure cascades to the Hub recording and usage row.
LiveKit Cloud may keep its own copy. Review its retention and delete that copy
separately. Oversized recordings and interrupted uploads can leave a transcript
with no playable recording. No object storage or remote deletion is configured.

## Checks

Run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm test:int` with the
disposable test database. In proxied development environments add
www.googleapis.com and oauth2.googleapis.com to NO_PROXY for the integration
test process so MSW handles the simulated Calendar calls. See tests/int/livekit.test.ts.
