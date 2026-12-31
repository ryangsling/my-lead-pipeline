# Cartesia inbound phone connection

Apply migrations through 0022 before opening Agent → Cartesia. Use a dedicated test agent and a public HTTPS Hub origin in APP_URL. The Hub does not update the provider's agent, prompt or number.

1. Use the agent ID to construct the webhook URL shown in the settings page. Create one v1 webhook and use it for both pre-call and post-call events. Store the signing secret in the Hub. Generate a separate random 32-byte token encoded as hex and store it in both the Hub and Cartesia's secret store.
2. Send a webhook test from Cartesia. Refresh the page to check the timestamp. This verifies the webhook signature only. Enable Hub tools when ready for an inbound test. A signing secret change requires a new test.
3. Configure the four POST URLs in the checklist. Use the secret token in X-Hub-Token. Use dynamic headers X-Cartesia-Call-Id from system__conversation_id and X-Cartesia-Agent-Id from system__agent_id. Never let the model supply these values or the workspace. Send flat JSON bodies.
4. Verify Google Calendar and subscribe the owner to lead_captured, urgent_callback and booking_new. Subscribe to form_submitted for web requests. Check the delivery log and schedule the existing sweep for retries.
5. Test a routine request, urgent backup, out-of-area callback and calendar outage on an inbound test line before routing customers. Check the lead, alert and calendar for each. A paused binding disables Hub tools only. It does not stop Cartesia from answering.

| Tool | Required fields | Optional fields |
| --- | --- | --- |
| check_availability | service | date, part_of_day, zip, city, address |
| book_appointment | service, slot_id, name, phone, problem, address, zip, confirmed (boolean true) | city, email, job_type |
| capture_lead | name, phone, problem | job_type, email, preferred_time, zip, city, address |
| notify_urgent | name, phone, problem, urgency (emergency or human_request) | job_type, email, zip, city, address |

Use a returned slot_id from the same call. Read back the caller's details and obtain an explicit yes before setting confirmed. The Hub checks the boolean and offered slot. It cannot independently verify spoken consent from a post-call transcript during the call. Only a response with data.appointmentId confirms a visit. A requested time still needs human confirmation.

Inbound calls require a signed call_initiation and expire for tool use after 30 minutes. Playground and web previews can leave post-call history but cannot run these tools. The Hub stores encrypted webhook bodies, conversation text, tool receipts and the alert log. Contact deletion and retention remove local call data. Cartesia-side deletion must be handled separately.

References: [Webhooks](https://docs.cartesia.ai/agents/webhooks), [tools](https://docs.cartesia.ai/agents/webhook-tools), [dynamic variables](https://docs.cartesia.ai/agents/dynamic-variables).

After migration 0023, a confirmed visit requires all three settings to agree. In Booking, disable workspace request-only mode and uncheck Request only for the tested service. Then opt that service into confirmed bookings on the Cartesia screen. Other services can remain request-only.

## Spoken review for the septic demo

Migration 0024 adds an opt-in `spoken_review` flag per binding. Wyatt uses this mode. The phone tools are `check_service` and `review_request`. Both use the authenticated headers above. Only the second takes contact details. Neither writes a contact, lead or appointment. Bind its response field `readback` to the Cartesia variable `hub_readback` for verbatim playback. The website-only booking tool must pass the system call direction into the existing form's rejection field to exclude phone calls.

After hangup the Hub checks the last successful review in the signed transcript against the caller's details, complete uninterrupted readback and affirmative response. Missing or inconsistent evidence leaves the conversation without a lead. Corrections need a fresh review. A saved request is never an appointment. A backup routes to the urgent channel. Outside-area inquiries stay outside scheduling. A missing calendar preserves the requested time. The alert is queued in the same transaction as the lead. Delivery requires a completed signed event.
