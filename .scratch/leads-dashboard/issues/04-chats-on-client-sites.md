# 04: Which chats exist on Client sites, and when does a chat become a Message?
> **Moved to GitHub as [#4](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/4) on 2026-10-17.** This file is frozen; edit the issue.

Type: research
Status: resolved
Blocked by: none
Map: [map.md](../map.md)

## Question

Chats are a Channel (Stefan, 2026-10-14). From the Client sites' code (Lovable):

- Which Client sites have a chat (Trake's Ridge chat since 2026-10-13, any others), what runs
  it (own edge function and model, a third-party widget), and what it stores.
- At what point does a chat hold enough to be a Message (a name plus phone or email)? What
  does the site do with it today (Trake: writes to `leads`)?
- Third-party chat widgets anywhere (GHL chat widget, Tidio and the like): what can they
  hand us?

Sources: `../royal-bully-ops/.scratch/lovable-email/audit.md` (As built table, ticket 27),
the Lovable projects listed there.

## Answer

Researched by a Claude subagent (2026-10-15) from the sites' code through Lovable, read-only;
full findings with citations in
[research/04-chats-on-client-sites.md](../research/04-chats-on-client-sites.md). San Antonio's
Housecall Pro scripts checked by Claude in `index.html` the same day.

- **Two of 12 Client sites have a chat.**
  - **Trake: Ridge**, its own edge function on the Lovable AI Gateway. It becomes a Message
    when the visitor confirms a name and phone (`save_lead`; email alone isn't enough), saved to
    `leads` with source `chat` and emailed. Only the visitor's lines are kept, with no link from
    the lead to the conversation; the lead gets a one-line summary written by the model.
  - **San Antonio Plumbing: Housecall Pro's chat bubble** (and its booking modal), neither in
    the audit. HCP asks for name and a texted-code-confirmed phone before the first message.
    Chats land only in the Client's HCP inbox; HCP webhooks need its MAX plan and carry no chat
    or message events. So this chat can't reach the app as things stand.
- **Flying Cow's chat-looking button only scrolls to the form. No site loads GHL's chat widget,
  Tidio, Intercom or the like.**
- **A new pattern for the shape:** some Channels live inside a tool the Client owns (Housecall
  Pro here), not on the site or with us. Ticket 06 must say whether those count and how they'd
  arrive; Housecall Pro is also a jobs CRM (02).
- **Open, raised to other tickets:** a chat's full transcript or a summary in the Message (06);
  whether a chat or call with no contact details is a Message (map, "Calls in detail");
  whether Royal Bully has access to San Antonio's Housecall Pro account and its plan (Stefan).
