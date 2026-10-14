# 04: Chats on Client sites

Ticket: leads-dashboard `.scratch/leads-dashboard/issues/04-chats-on-client-sites.md`.
Gathered 2026-10-15, read-only (Lovable `list_files`, `read_file`, `get_project`,
read-only `query_database` SELECTs on schema and aggregates; Housecall Pro's own help pages).
Nothing was sent, edited or deployed. No chat or lead content was read, only counts.

## Status

**Complete** for the 12 client sites in the audit's tables (11 from the 2026-10-09 table, plus
John's Roofing from ticket 33). Two caveats under Coverage: one optional extra (Over Armor) was
checked by database only, and what a Housecall Pro chat creates on the HCP side was not
verified (no HCP account access).

## Answer in brief

- **Two of the 12 sites have a real chat.**
  - **Trake Construction:** Ridge, its own AI chat, run by its own edge function.
  - **San Antonio Plumbing:** a third-party **Housecall Pro chat bubble**. Nothing in the
    audit or ticket 27 mentions it.
- **Flying Cow** shows a chat-shaped button that only scrolls to the contact form.
- The other nine have no chat in code and no chat tables.
- **A Ridge chat becomes a Message when the visitor confirms a name and phone number.** The
  model then calls `save_lead`, which saves a `leads` row with source `chat`. Email is optional.
  Before that confirmation, Ridge keeps only the visitor's own lines, with no name and no link
  to any lead.
- **The Housecall Pro chat collects a name and a texted-code-verified phone before the
  first message.** So every HCP chat is Message-shaped from its start. But it goes only into
  the client's own Housecall Pro inbox. Nothing reaches the site's database or Royal Bully.
  HCP's documented webhooks have no message or chat event, and they need HCP's MAX plan.

## Per site

| Site | Lovable project | Chat? | What runs it | What it stores | When it holds a name plus phone or email | What happens today |
| --- | --- | --- | --- | --- | --- | --- |
| Trake Construction | `18b8da40-0c01-48e6-a297-5f2858e71ab7` | **Yes: "Ridge"**, site-wide | Own edge function `chat`, Lovable AI Gateway, model `google/gemini-3-flash-preview` | `chat_conversations` (session id) and `chat_messages` (**user turns only**). A confirmed callback goes to `leads` (`source_page` "chat"), mirrored to `contact_submissions` | After the visitor confirms name and phone and the model calls `save_lead` | Saved through `_shared/lead-intake.ts` (same path as the lead form), then emailed to Michael and Denton@ |
| San Antonio Plumbing | `c53118ef-2648-4f6e-ab17-c42ce5bcf639` | **Yes: Housecall Pro chat bubble**, site-wide (`index.html`) | Third-party script `chat.housecallpro.com/proChat.js` | Nothing in Lovable. The database has only `blog_categories`, `blog_posts` and `newsletter_subscribers` | Before the first message: HCP asks for name and phone and verifies the phone by text code | Lands in the client's Housecall Pro Inbox, "Customers" channel. Royal Bully sees nothing |
| Flying Cow | `e89992f3-63fd-4ce7-8e52-315783b19490` | No (chat **icon** only) | `StickyContact.tsx`: a `MessageCircle` button linking to `#contact` | No chat tables | n/a | The button scrolls to the contact form |
| Adventure Rhyme | `350f845a-4ac1-4415-b34f-b17d876a6664` | No | n/a | `contact_messages` is the contact form, not a chat | n/a | n/a |
| Homebase Roofing | `5fbbe5ef-e6db-4bec-99b9-eb504117d361` | No | n/a (the "damage checker" is a fixed 4-question quiz; `ai-gateway.server.ts` is a generic fetch helper) | `lead_sessions` is the form's sessions, not a chat | n/a | n/a |
| Trinity Hearing | `8e8d7907-1fe0-43a7-8e93-0a6073196b5d` | No | n/a | none | n/a | n/a |
| The Wedge | `fb3d88ae-4f70-401b-ba98-d578f59647e6` | No | n/a (bookings link out to YourGolfBooking) | none | n/a | n/a |
| Drainiacs | `f465e7a4-555d-4780-800a-7f424b905eee` | No | n/a | none (`appointment_requests`, `user_roles`) | n/a | n/a |
| Art Electric & HVAC | `1240aba0-72b5-4d4d-b685-d070676c634d` | No | n/a | none (`contact_submissions`) | n/a | n/a |
| Omerta tattoo | `a351e36e-abab-40da-8191-7b7efa4b9935` | No | n/a | none | n/a | n/a |
| Nu Sunn | `df0b2459-c2db-423c-a297-3d721137b9f6` | No (`FloatingCTA` links to `/quote`) | n/a | none | n/a | n/a |
| John's Roofing | `0017905a-0f81-485d-90b1-514a5dbdcc36` | No | n/a | none (`blog_post_views`, `community_alerts`, `leads`, `user_roles`) | n/a | n/a |

Also seen, outside the 12:

- **Trake Roofing & Restoration** (`88fbfc68-18e4-445e-b494-5bbcc66b9a5d`, a mockup on
  lovable.app only) has the **old** Ridge.
- **Over Armor** (`dd189cb4-5e21-4c5f-835f-d7356affca57`, an active Client still on a draft) has
  no chat tables (`funnel_events`, `leads`, `user_roles`). Its code wasn't listed.

## Findings, with citations

### 1. Trake Construction: Ridge (own AI chat)

Project `18b8da40-0c01-48e6-a297-5f2858e71ab7`, HEAD `71c870b` (last edit 2026-10-13 02:14 UTC).

- **Where it shows:** `src/components/layout/SiteLayout.tsx` renders `<ChatWidget />` on every
  page that uses `SiteLayout`. The widget is `src/components/chat/ChatWidget.tsx`, a bottom-left
  button labelled "Ask Ridge".
- **What runs it:**
  - The widget posts `{ sessionId, messages }` to `${VITE_SUPABASE_URL}/functions/v1/chat`
    with the publishable key as Bearer (`ChatWidget.tsx`, `send()`).
  - `sessionId` is a random UUID kept in `localStorage` under `apex_chat_session`.
  - The function `supabase/functions/chat/index.ts` calls
    `https://ai.gateway.lovable.dev/v1/chat/completions` with `LOVABLE_API_KEY`, and
    `const MODEL = "google/gemini-3-flash-preview"`. It streams the reply as SSE.
  - Before the model runs, the function checks the site's public key and applies a per-IP
    limit: 30 messages per 10 minutes, on a hashed IP, bucket `chat` in `rate_limits`.
- **What it stores (`chat/index.ts`, "Persist last user message"):**
  - One `chat_conversations` row per `session_id`.
  - Each new **user** turn goes into `chat_messages` (`role: "user"`, content capped at 4000
    characters).
  - **Ridge's replies are never stored**, and neither is the tool call.
  - Schema (`information_schema`): `chat_conversations(id, session_id, created_at)` and
    `chat_messages(id, conversation_id, role, content, created_at)`.
  - Live counts: 4 conversations and 6 messages, 2026-04-28 to 2026-10-12. All 6 rows have
    role `user`. One message matches a phone-number pattern and one an email pattern
    (aggregates only).
- **When it becomes a Message:**
  - The system prompt says: "Once you have a name and a phone number, repeat them back … and
    ask them to confirm. Only after they clearly confirm, call the save_lead tool".
  - The tool schema is `required: ["name", "phone", "summary"]`, with `email` and `address`
    optional (`TOOLS` in `chat/index.ts`).
  - On a `save_lead` call the function runs
    `intakeLead(supabase, req, { submission_id: conversationSubmissionId(sessionId), name, phone, email, address, message: summary, source_page: "chat" })`.
  - **So the threshold is a confirmed name plus phone. A name plus email alone is not
    enough:** `phone` is required by the tool, and by `LeadSchema` in `_shared/lead-intake.ts`
    (`phone: z.string().trim().min(7).max(32)`).
- **What the site does with it (`supabase/functions/_shared/lead-intake.ts`):**
  1. It validates the input.
  2. It de-duplicates on `submission_id`: one chat lead per browser session per UTC day,
     through `conversationSubmissionId`, a SHA-256 of `chat:<sessionId>:<YYYY-MM-DD>`.
  3. It rate-limits on a hashed IP: 3 leads per 10 minutes, bucket `lead-form`, shared with
     the lead form.
  4. It inserts into `leads`. The ticket-09 trigger `mirror_lead_to_contact_submissions`
     copies the row into `contact_submissions`.
  5. It emails through `notifySubmission` and records `notification_results`,
     `notification_sent_at` and `notification_error` on the row.
  6. Ridge is told the outcome (`{status}`) and promises a text only on `"ok"`; otherwise it
     asks the visitor to call.
- **What reaches `leads`:**
  - `leads` columns: `id, created_at, name, phone, email, address, service_interest, message,
    source_page, status, notification_results, notification_sent_at, notification_error,
    submission_id`.
  - **No conversation id or transcript is kept on the lead.** Only the model's one-line
    `summary` goes in `message`.
  - Live: 1 `leads` row with `source_page = 'chat'`, created 2026-10-12 19:01 UTC. That is
    ticket 27's live test, whose heading says 2026-10-13. The difference is probably the time
    zone or the comment's date; not checked further.

### 2. San Antonio Plumbing: Housecall Pro chat bubble (third-party)

Project `c53118ef-2648-4f6e-ab17-c42ce5bcf639`, HEAD `8c365db` (last edit 2026-10-06).

- **Where it shows:** `index.html` (end of `<body>`) loads two Housecall Pro scripts:
  - `<script async src="https://online-booking.housecallpro.com/script.js?token=…&orgName=SAN-ANTONIO-PLUMBING">`
    (the token isn't reproduced here)
  - `<script id="housecall-pro-chat-bubble" src="https://chat.housecallpro.com/proChat.js" … data-organization="…" defer>`
  - Lovable's screenshot of the project (`get_project`) shows a round chat bubble at the
    bottom right of the homepage.
- **The booking modal behind "BOOK NOW" is also Housecall Pro.** `src/lib/booking.ts` says
  "Opens the Housecall Pro online booking modal injected via index.html". It calls
  `window.HCPWidget.openModal()` and falls back to scrolling to `#contact`. This answers the
  audit's "Not covered" item ("San Antonio Plumbing's booking modal").
- **What the site stores:** nothing from the chat. The project has no edge functions; the only
  `supabase/` files are `config.toml` and one migration. Its public tables are
  `blog_categories`, `blog_posts` and `newsletter_subscribers` (`information_schema`).
- **When it holds a name plus phone** (Housecall Pro help, "Add a chat bubble to any website",
  updated 2026-07-15): the visitor must "Enter their name and phone number. They'll then
  receive a 4-digit verification code via text message and must enter it to begin the
  conversation."
  - So **every HCP chat carries a verified name and phone from its first message**.
  - Messages "appear in your Housecall Pro Inbox → Customers channel" ("Chats from your
    Website"). The article doesn't say whether a customer or lead record is created.
- **What HCP can hand us** (Housecall Pro help, "How to enable webhooks", 2026-07-16):
  - "Webhooks is only available on the MAX plan."
  - Events include `customer.created/updated/deleted` and
    `lead.created/updated/converted/lost/deleted`.
  - **No message, chat or conversation event is listed.**
  - Today the only copy of a San Antonio chat is in the client's HCP account.

### 3. Flying Cow: chat-shaped button, no chat

Project `e89992f3-63fd-4ce7-8e52-315783b19490`. In `src/components/StickyContact.tsx`, a block
commented `{/* Desktop chat widget */}` is an `<a href="#contact">` with a `MessageCircle` icon,
labelled "Request a free roof check". `src/routes/__root.tsx` loads only Google Analytics and
JSON-LD. There are no chat tables.

### 4. The other nine: no chat

For each, the root layout or `index.html` and the site-wide layout component were read, and
every file name was listed:

| Site | Files read |
| --- | --- |
| Adventure Rhyme | `src/routes/__root.tsx` |
| Homebase | `src/routes/__root.tsx` |
| Trinity | `index.html`, `src/App.tsx`, `src/components/layout/Layout.tsx` |
| The Wedge | `index.html`, `src/App.tsx`, `src/components/layout/Layout.tsx` |
| Drainiacs | `src/routes/__root.tsx`, `StickyCTA.tsx` |
| Art Electric | `src/routes/__root.tsx`, `src/components/site/SiteLayout.tsx` |
| Omerta | `index.html` |
| Nu Sunn | `index.html`, `FloatingCTA.tsx` |
| John's Roofing | `src/routes/__root.tsx`, `src/components/site/PageShell.tsx` |

None loads a third-party script beyond fonts and JSON-LD. No file name contains chat, bot,
widget or messenger. No public table name matches chat, conversation, message, transcript or
session, apart from `contact_messages` (Adventure Rhyme's contact form) and `lead_sessions`
(Homebase's form).

### 5. Outside the 12: the old Ridge on the Trake Roofing mockup

Project `88fbfc68-18e4-445e-b494-5bbcc66b9a5d`, `supabase/functions/chat/index.ts`:

- It has the **pre-ticket-27** prompt: "If they share a name, phone, or address, gently
  confirm it and tell them a Rockwall project manager will text within 1 business hour".
- It has no `save_lead` tool.
- Its chat and lead tables are empty (0, 0, 0). It is not live on a domain (audit), so it is
  harmless today. If it is ever published to a domain, it repeats ticket 27's broken promise.

## Facts and hypotheses

**Facts** (read in code or the database, cited above):

- Only Trake (own AI) and San Antonio (Housecall Pro) have a chat among the 12.
- Ridge stores user turns only, plus a `leads` row once a name and phone are confirmed.
- The `leads` row has no pointer back to the conversation.
- San Antonio's chat and booking go to Housecall Pro, and the Lovable project keeps nothing
  from either.
- HCP verifies the phone by text before a chat starts. HCP webhooks need the MAX plan and
  list no message event.

**Hypotheses** (not verified):

- A Housecall Pro chat **probably** creates or matches a Customer in HCP, since the visitor is
  identified by a verified phone and lands in the "Customers" channel. If so, a
  `customer.created` webhook (MAX plan only) could signal a new chat person, but not the
  message text. Needs HCP account access or HCP API docs.
- HCP's API may expose conversations or messages outside webhooks. Not checked; HCP's public
  developer docs weren't read.
- Ridge's in-chat text that isn't stored (Ridge's own replies) would matter for a transcript.
  Storing it is a site change, not something available today.
- Neither GHL's chat widget nor Tidio, Intercom, Crisp, Tawk, Drift, HubSpot, Zendesk,
  Botpress, Voiceflow, ManyChat or Chatbase is on any of the 12. This follows from reading
  each site's `index.html` or root and layout files and listing every file. A script injected
  at runtime from inside a page component (not the layout) would be missed. No such file name
  turned up.

## Coverage: what was searched and how

- **Project ids:** Lovable `list_projects` (published, workspace `23vdM7OWJJYhVySdJ0VB`) matched
  to the audit's short ids.
- **Files:** Lovable `list_files` paged through the **whole tree at HEAD** for each of the 12;
  every path was scanned for chat, widget, bot, assistant and messenger names, and every
  `supabase/functions/*` was noted. Read in full:
  - each site's `index.html` (Vite sites) or `src/routes/__root.tsx` (TanStack sites)
  - its site-wide layout component
  - any floating or sticky component (`StickyContact`, `StickyCTA`, `FloatingCTA`,
    `damage-checker`)
  - Trake's `ChatWidget.tsx`, `SiteLayout.tsx`, `SocialDock.tsx`, `chat/index.ts` and
    `_shared/lead-intake.ts`
  - San Antonio's `booking.ts`
- **Databases:** `information_schema.tables` (public schema) for each of the 12, plus Trake
  Roofing and Over Armor. For Trake: column lists of the chat tables and `leads`, and counts
  (conversations, messages, user vs other roles, regex-match counts for a phone or email, chat
  leads). **No row content was read.**
- **Third-party docs:** Housecall Pro help center articles 6060766 (chat bubble) and 5683520
  (webhooks), read through WebFetch.
- **Locator only:** older local clones of seven site repos
  (`…/royal-bully-ops/…/scratchpad/repos`) were grepped for widget signatures to find leads
  quickly. Every claim above comes from Lovable at HEAD, not from those clones.
- **Not done:**
  - the live sites weren't opened in a browser
  - Housecall Pro wasn't signed into, and San Antonio's HCP plan wasn't checked
  - Lovable chat histories (`list_messages`) weren't read to learn when or why the HCP chat
    was added
  - Over Armor's code wasn't listed

## Open questions

1. **San Antonio's chats:** who answers them today (the client in Housecall Pro), and does
   Royal Bully have any access to that HCP account? Without it, San Antonio's chat Channel
   can't reach the leads app.
2. **Housecall Pro plan:** is San Antonio on HCP's MAX plan? Webhooks need it. Even then, the
   documented events are customers and leads, not messages.
3. **What a Ridge chat Message should hold:** today the app would get one `leads` row with a
   model-written summary. Is that enough for a chat Message, or should the site keep and send
   the transcript (it stores only user turns now)?
4. **Is a chat with no contact details a Message?** Ridge conversations that never reach
   `save_lead` exist only in `chat_messages`, with no name. This is the same question the map
   raises for calls.
5. **The old Ridge on the Trake Roofing mockup:** is that project ever going live? If so, it
   needs ticket 27's fix first.
6. **San Antonio's "Get a quote" and contact form** are fake (audit, 2026-10-09). Was San
   Antonio left out of the ticket-19 rollout because Housecall Pro is meant to be its intake?
   The "As built" table doesn't list it.
