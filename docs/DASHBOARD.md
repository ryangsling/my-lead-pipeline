# Agent Hub dashboard

Apply migration `0021_lead_inbox` before opening this version against an existing database.
The migration adds follow-up and assignment to jobs. Existing jobs without a linked appointment start in Open, including older leads. Review those before using the counts for reporting.

- `/` lists active clients. Integration status reflects stored workspace tests only. It does not probe providers or include inherited global credentials.
- `/w/[slug]` shows local-day visits with a calendar event, recent conversations and inbox counts.
- `/w/[slug]/inbox` orders urgent leads, callbacks and booking requests oldest first within each group. Assign to me claims an unassigned lead. Called back and Lost remove it from Open and acknowledge any urgent event. All leads includes closed records and lets an admin reopen them. Reopening does not restart an escalation timer.
- A linked visit gets its status from the appointment. The inbox has no manual Booked action.

The booking confirmation setting applies to the public form, voice and chat. A valid offered slot can become a request if its calendar recheck fails. Uncertain calendar writes still use the existing reservation recovery path.

Subscribe a workspace notification channel to Lead captured for routine phone and chat alerts. Urgent callbacks and form submissions have separate subscriptions. Run the sweep for retry delivery. No Make scenario is required.

This branch does not change external agent bindings. Calls made to a provider that still sends tools to a separate demo site will not appear here.

## Service controls and alert history

Migration 0023 preserves existing service behavior and sets new and cloned services to request-only. In Booking, leave Request only selected until you test the calendar. Workspace-wide request mode takes precedence. Cartesia additionally requires the service to be enabled on the agent's settings page. A public form that was opened in request mode cannot silently switch to an instant booking.

Open a conversation from Lead inbox to see associated owner alerts, attempts, local timestamps and recorded delivery errors. Sent means the notification transport accepted the alert. It does not verify that a person saw it.
