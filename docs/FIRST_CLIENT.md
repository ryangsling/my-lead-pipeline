# First-client readiness

Keep Vapi available during verification. The browser worker has no inbound telephone provisioning or live transfer. Do not direct client traffic here until all gates below have an owner, date and pass result. Use a separate demo project and fictional data throughout testing.

## Access and credentials

1. In Supabase Authentication enable TOTP enrollment and verification. Restrict signups and use individual invited admin accounts. Set ADMIN_EMAILS to their exact email addresses. Configure SUPABASE_URL and SUPABASE_ANON_KEY in the Hub secret store. Use the existing Hub deployment instructions for database access, APP_URL, encryption and cron keys. Preserve the encryption key across restarts. Never put credentials in browser variables, tickets, logs or screenshots.
2. Supervise the first sign-in before exposing an account. An allowed admin with a password and no verified factor can initiate enrollment. Scan the private QR in an authenticator and enter the six-digit code. Sign out and sign in again. Before entering the second code, a direct GET to /api/workspaces should return 403. Verify a wrong code fails and a current code unlocks the dashboard. The Hub requires Supabase assurance level aal2. Verify a second authorized administrator independently before handoff.
3. For a lost device, verify identity out of band. Remove the account from ADMIN_EMAILS, revoke sessions in Supabase, reset the password and have the project administrator reset the affected factor. Allow outstanding access tokens to expire. Restore access only for supervised enrollment. Never turn off the Hub check.
4. Follow [LiveKit credentials and local setup](LIVEKIT.md). Use the **same test project** for the server and worker. Copy LIVEKIT_URL from project settings and generate LIVEKIT_API_KEY and LIVEKIT_API_SECRET in Settings → API keys. Create an independent 32-byte random HUB_VOICE_SECRET in a password manager, encoded as 64 hex characters, for both services. HUB_URL is the Hub origin from the worker's perspective, with no path. Use http://127.0.0.1:3000 only on the same host and HTTPS for a remote worker. No provider keys go into the Cloudflare site.
5. Before provisioning anything, review provider limits, billing alerts, consent, data residency and storage duration. Keep real phone numbers, dispatch rules and paid services out of this dry run. The GitHub secret scan runs on pushes and pull requests. Require it in branch protection after checking its first run. If it finds a credential, revoke and replace it before cleaning history. Keep redaction enabled.

## Configure a workspace

Open **New workspace → Clone workspace settings** and choose a reviewed template. Enter the new identity, unique slug, country, timezone, service ZIPs and cities, hours description, policies and retention period. Verify the copied services, prices, working hours, buffers, booking mode and model chains. Service labels, price text and voice IDs can be client-specific. Only use a template whose configuration may be shared. Cloning immediately creates an active workspace with fresh public booking and chat identifiers. Use a private test environment until configuration is complete.

Connect a dedicated test calendar, configure the assistant and chat providers, set test notification destinations and send synthetic checks only after approval. Include Telegram and Resend booking, lead, urgent and missed-call alerts and an escalation destination. Check that no source contacts, bookings, credentials, provider accounts, notifications, calendar identifiers or phone routes came across. Review starting prices with the owner. Set LiveKit rates, daily alert and cap before enabling voice. Recording, transfer and LiveKit start disabled on a clone.

### Recording and erasure

- Set **Workspace settings → Data retention** in days. The default is 90. The authenticated /api/cron/sweep job must run regularly. Check retention failures, pending provider deletions and manual cases. Run enough batches to clear the backlog. Lowering retention can permanently erase data on the next sweep.
- In **Agent → LiveKit**, configure the optional additional notice and approve notice-based recording only after legal and storage review. The standard AI disclosure and recording warning remain. This does not collect an affirmative yes. SDK capture can begin before speech. Leave recording off wherever prior opt-in is required. The Vapi Calls setting is separate. Changes affect new sessions. End active sessions before a policy change.
- **Conversations → call → Delete recording** removes only the encrypted Hub audio. **Erase call data** removes the transcript, audio, summary, related jobs, receipts and alerts and anonymizes linked appointments. It preserves the contact. **Contacts → contact → Delete** covers linked calls. Check any unlinked calls separately. Verify playback links fail, refresh the dashboard and check the deletion audit. Check the test calendar separately for pending anonymization.
- Review and delete retained copies in LiveKit Cloud, messaging systems, provider logs and backups using their own controls. Record evidence without copying personal data. A successful local audit cannot attest to those systems.

### Abuse and spend review

| Surface | Allowance |
| --- | --- |
| Chat | 20 turns per client and 120 per workspace per 10 minutes, plus session limits |
| Booking submissions | 5 per client and 20 per workspace per 10 minutes |
| Slot searches | 60 per client and 300 per workspace per 10 minutes |
| Browser tokens | MFA admin only, 5 per workspace per minute, 120-second join token |
| Worker | Five-minute shutdown timer per job |

Use CHAT_TRUSTED_IP_HEADER and PUBLIC_BOOKING_TRUSTED_IP_HEADER only when the ingress overwrites the selected header and direct access cannot bypass it. Without trusted IPs, callers share the unknown bucket. Apply edge limits to request sizes, malformed requests and unknown keys. Fixed windows allow bursts around boundaries. Verify 429 responses and that rejecting searches does not consume booking capacity.

The local Lone Star seed sets a $5 daily admission budget. The default reservations are $1 per voice token and $0.05 per chat turn. These are sample assumptions. Adjust upward for worst-case usage and retries. The budget uses workspace-local midnight, includes unused tokens and has no refunds. A second check compares priced voice costs with the cap. Zero stops new browser calls and chat, blank disables the cap. The dashboard alert is independent. Outstanding calls, unpriced activity, chat billing, storage, telephony and other services can exceed estimates. Set provider-side limits and monitor invoices before any paid test. No SIP admission path exists yet. Block telephone launch until equivalent controls are verified there.

## Acceptance record

With a disposable local Compose agenthub_test database, run `bash scripts/check-first-client.sh` from the repository root. This exercises the signed bridge, MFA mocks, browser-token limits, clone isolation, privacy, calendar and alert mocks, readback and fallback tests. Run the full suite separately. For the first authorized real browser call, start the Hub and [worker](../worker/README.md), open /w/lone-star-septic/agent/livekit, allow microphone access and use a headset. Record pass or fail for each row. Never use real customer data.

| Scenario | Required observation |
| --- | --- |
| Routine pumping | In Grapevine 76051 ask for tomorrow. Check calm male voice, AI disclosure and configured notice. Confirm one offered time. Verify one event, one reference, owner delivery, transcript, disposition, cost and summary. |
| After hours | Repeat after closing in Central time. Confirm the next eligible opening respects notice, buffers and Sunday closure. |
| Full calendar | Block the test calendar. Verify a callback lead and alert with no appointment. |
| Outside area | Try 90210. Verify lead capture and no booking. |
| Urgency | Simulate a backup, then separately ask for a human. Verify an alert arrives during the call, no emergency dispatch promise and no transfer. |
| Retry | Repeat the same booking confirmation. Check one appointment and one notification. |
| Correction | Change the name, phone, address or problem during readback. Verify all four details are repeated correctly and a fresh yes is required. |
| Audio | Interrupt a normal reply. Listen for prompt stop, natural pauses and working mute/end controls. Measure turn latency. Verify playback and deletion, then repeat with recording off. |

## Recovery

- **Unexpected spend or abuse** — Set the cap to zero, disable the agent, end active rooms in the test project and pause affected integrations. Check provider usage and investigate before restoring limits.
- **No audio or heartbeat** — Check microphone permissions, worker registration as hub-voice, matching project, HUB_URL, time synchronization and signing key. Heartbeats appear only during calls. Inspect failed reports in the dashboard. Rotate exposed keys in both stores and restart affected processes.
- **Provider outage** — Review per-layer health and quota. Move a verified fallback to first place, disable the failing entry and save. Start a fresh test session because existing calls use snapshots. Exercise STT, language model and synthesis independently. Verify usage identifies the replacement. If the chain fails, stop tests and use the callback workflow. Restore the former order only after a successful probe.
- **Ambiguous booking or notification** — Check the calendar, appointment status, audit and delivery logs before retrying. Run the authorized reconciliation sweep and inspect manual cases. Avoid creating a second booking. For an undelivered urgent alert, contact the designated test owner through the agreed fallback.
- **Missing recording or failed report** — Inspect the worker shutdown result, Hub receipt and provider copy. Check notice playback, file size and retention. Never synthesize consent or replay a deleted recording. Keep Vapi available until verification passes.
