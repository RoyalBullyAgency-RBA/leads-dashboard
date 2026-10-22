Part of #39 (verdict: variant F, 2026-10-20). Map: #12.

## Problem Statement

After picking a Client in the switcher, Stefan and Michael land on one long table of calls, newest first. To learn anything from it (did the people who called get reached? who keeps calling back? which Source brings people in?) they have to click call after call and keep the story in their heads. Michael's reason for the dashboard, from the 2026-10-13 SyncUp, is "so that when we do get a lead in, I know who should be paying us commissions off of these jobs." Stefan wants each Lead's lifecycle: what happened and what came of it. The table answers neither. It is also all white, so the parts of the page are hard to tell apart without concentrating (#39).

## Solution

A Client's view opens on **variant F** of `prototype/client-view` (8e9a482): a read-only view of the Client's Leads over the last 30 days.

- **A dark band at the top** answers "did the people who called get reached?": People who called (and how many are new), Reached, Follow-ups, Never reached, and one bar splitting them.
- **Analytics** under it: calls per week over the last 26 weeks, and people by Source with how many of them were never reached.
- **A contact list:** everyone with a call in the period, latest touch first (answered or not), under a heading per day. Each row is a phone number, its state and a plain sentence of what happened ("Called 3 times since Oct 11 · missed twice, answered once · last talked Oct 17 for 2:45"). Tabs: Contact list (the default), New leads, Follow-ups.
- **A Lead, when picked:** its sentence, an empty Outcome slot (whether it became a Job, read from the Jobs CRM later), an empty "From the calls" slot (what the transcripts will say, later), and every call, shown by default.
- **Where this comes from** at the bottom: what feeds the Client and how many calls came in through each feed.

The view contacts nobody and changes nothing (Stefan: read-only is a product decision). It is a useful view, not a CRM.

## User Stories

Opening a Client
1. As Michael, I want a Client's view to open on how its callers were handled, so that I see at a glance whether the leads we sent got picked up.
2. As Stefan, I want the period to be the last 30 days, shown at the top of the band, so that I know what the numbers cover.
3. As Michael, I want the top band to look clearly different from the rest of the page (dark, set apart), so that I can find the headline without reading.
4. As Michael, I want the analytics, the contact list and the bottom section on visibly separate panels, so that I can tell the parts of the page apart while scrolling.
5. As Stefan, I want the view to say "No Messages yet" with the way to connect a CallSling company when nothing feeds the Client, so that an empty Client isn't mistaken for a broken page.
6. As Stefan, I want a Client with calls, but none in the last 30 days, to show zeros in the band and say nobody called in the last 30 days, so that a quiet month reads as quiet.

The headline band
7. As Michael, I want the number of people who called in the period, so that I know how many leads came in, counted as people rather than calls.
8. As Michael, I want how many of them are new (their first call is in the period), so that I can tell fresh leads from repeat callers.
9. As Michael, I want how many were Reached, so that I see how many got through.
10. As Michael, I want how many are Follow-ups (reached before and calling again), so that I see who keeps coming back.
11. As Michael, I want how many were Never reached, with their share of everyone, marked as a warning when it isn't zero, so that the leak stands out.
12. As Michael, I want one bar split into Reached, Follow-up and Never reached, with a legend and counts, so that the proportions read in one look.
13. As Stefan, I want a note in the band that Reached only sees answered calls through CallSling, and that a call back from the Client's own phone isn't seen, so that nobody reads Never reached as proof the Client didn't call.

States of a Lead
14. As Stefan, I want a Lead with not one answered call to be Never reached, so that the leak is named plainly.
15. As Stefan, I want a Lead who was answered, perhaps after missed calls, and has no answered call before their latest one, to be Reached, so that a missed call followed by contact counts as contact made.
16. As Stefan, I want a Lead with an answered call before their latest call to be a Follow-up, whatever happened on that latest call, so that someone we've spoken to who calls again is told apart from a first contact.
17. As Stefan, I want a Lead's state worked out from all of their calls the app holds, not only the ones in the period, so that someone reached two months ago and calling again today is a Follow-up.
18. As Stefan, I want the state to come from the calls only, with nothing to drag or set by hand, so that the view stays read-only and nobody keeps it up to date (no Kanban).
19. As Stefan, I want a call whose status CallSling left empty or unrecognised counted as a call but as neither answered nor missed, so that an odd status doesn't invent contact.

Analytics
20. As Michael, I want calls per week over the last 26 weeks, so that I can see whether the volume is growing or falling.
21. As Michael, I want people per Source in the period, the most first, so that I see which Source brings people in.
22. As Michael, I want each Source's count of people never reached, or "everyone reached", so that I see where leads leak.
23. As Stefan, I want Sources named by the labels typed per tracking number on the CallSling page, or the number itself while it has none, so that Sources mean what we set (#32), not CallSling's campaigns or the CSV's Source column.
24. As Stefan, I want to pick a Source to narrow the contact list to its people, kept in the address, so that the Source filter from #32 still works and a filtered view can be linked to.

The contact list
25. As Michael, I want everyone with a call in the period listed, latest touch first, answered or not, so that I see who called most recently.
26. As Michael, I want the list under a heading per day (Central), with how many people that day, so that I can find a day quickly.
27. As Michael, I want each row to show the time of the latest call, the phone number, the state and the Source, so that I know who and where from without opening anything.
28. As Michael, I want each row to say in words what happened (how many calls since when, missed and answered counts, when we last talked and for how long, or "never answered"), so that I don't have to click each number to learn it.
29. As Michael, I want Never reached rows marked in red, so that the leak stands out in the list too.
30. As Michael, I want a New leads tab, with its count, listing people whose first call is in the period, so that I can look at fresh leads only.
31. As Michael, I want a Follow-ups tab, with its count, so that I can look at the people calling again.
32. As Stefan, I want the chosen tab kept in the address, so that the back button undoes it and a tab can be linked to.
33. As Stefan, I want phone numbers shown as (972) 555-0100, so that they read like phone numbers.
34. As Stefan, I want a call with no caller number to be a Lead of its own, shown as "No number", so that it is never merged with another call by guesswork.

A Lead
35. As Michael, I want to pick a Lead and see it beside the list on a wide screen, and full screen on a phone, so that I can read it without losing my place.
36. As Michael, I want the most recent Lead open when the view first loads on a wide screen, so that the space beside the list is never empty.
37. As Stefan, I want the open Lead kept in the address, so that I can send Michael a link to one Lead.
38. As Michael, I want the Lead's number, state and sentence at the top of it, so that I know whose story this is.
39. As Stefan, I want an Outcome slot saying the outcome isn't known yet and will come from the Client's Jobs CRM, so that the place for "did this become a Job?" is there before the read exists.
40. As Stefan, I want a "From the calls" slot saying name, address and what they asked for will come from the call transcripts, so that the place for it is there before transcription exists.
41. As Michael, I want every call of the Lead shown by default, newest first, each with its status, length, time (Central) and Source, so that the whole history is there without another click (Stefan).
42. As Michael, I want a button to fold the calls away and back, so that a long history can be put aside.
43. As Stefan, I want each call with a recording to open it in CallSling, until the app keeps its own copy, so that I can listen now; an inline player that seeks comes with the stored recordings.
44. As Stefan, I want each call's raw record (everything CallSling sent, and its earlier deliveries) one click away, so that nothing captured is hidden by the new layout (#23).
45. As Stefan, I want a Lead's calls from before the period included, so that a Follow-up shows the call that made them one.

Where this comes from
46. As Stefan, I want a section at the bottom naming what feeds the Client (its CallSling companies and their tracking numbers with Sources, as the Channels panel does today), so that I can check the view's inputs.
47. As Stefan, I want it to say how many of the Client's calls came in through each feed (today only CallSling's webhook), so that when the API relay arrives each stretch of history is accounted for.
48. As Stefan, I want a link from there to the CallSling page, where links and Source labels change, so that the view itself stays read-only.
49. As Stefan, I want the view to name CallSling companies, not campaigns, so that I see the business (the campaign stays the lookup; Q15 of the CSV import grilling).

Boundaries
50. As Stefan, I want nothing on the view to call, text, email or block anyone, so that the dashboard never contacts a person (the Client calls back).
51. As Stefan, I want the agency view, the CallSling page and Unassigned unchanged, so that setup stays where it is (#26).
52. As Stefan, I want the view to work the same whatever feeds the calls (the webhook now, the API relay later), so that the relay changes only where calls come from.

## Implementation Decisions

_Claude's, as implementation, except where attributed to Stefan._

**Stefan's decisions (#39, 2026-10-20):** variant F; who uses it (Stefan and Michael, Michael the end user); read-only; the three states and their meaning; readable rows over compressed ones; no Kanban; 30 days as the period, custom range deferred; every call shown by default; Sources are the per-number labels; a Lead is a phone number for calls, merged only when certain; the app will keep its own recording copies (a separate effort).

**One new module: a Client's Leads over a period.** A pure function, deep and with a small interface, beside the routing. Input: the Client's Messages (as `Routing.messagesFor` gives them, newest first, every call the app holds), `sourceOf`, and `now`. Output: everything the view shows, computed, so the page only lays it out:
- the period (30 days back from `now`);
- the headline: people who called, new, and the count per state;
- the contact list: Leads with a call in the period, latest call first, grouped by Central day, each with its state, Source and sentence;
- people by Source (each with its never-reached count), and calls per week for 26 weeks;
- each Lead's calls, newest first.

A Lead groups the Messages of one caller number; a Message with no caller number is a Lead of its own. Grouping is by the number as stored (E.164), never by name.

**Call kinds and states**, from the prototype (trimmed):

```ts
// CallSling's own statuses, read as three kinds. Empty or unknown is "unknown".
kind(status): "completed" | "recording" → "answered"
              "missed" | "no-answer" | "busy" | "failed" → "missed"   (case-insensitive)
              anything else → "unknown"

// Over every call the app holds for the Lead, not only the period's.
state(lead):
  no answered call                          → "Never reached"
  an answered call before the latest call   → "Follow-up"
  otherwise                                 → "Reached"
```

**New** means the Lead's first call the app holds is in the period. **A Lead's Source** in the counts is its latest call's Source (as in the prototype). Days and weeks are cut in Central, matching the rest of the app.

**The sentence**, from the prototype: "Called once" or "Called N times since <first call's date>"; then, when there is more than one call or a missed one, "missed X, answered Y" (each part only when non-zero, "once"/"twice"/"N times"); then "last talked <date> for <length>" from the latest answered call, or "never answered". Parts joined with " · ".

**The page.** The Client's route renders variant F's layout over the module's output: the dark band (with the CallSling-only note), the two analytics panels, the contact list and the Lead side by side on a wide screen, the bottom section. The rest of the page sits on a grey ground with white panels, so the parts are visibly separate (#39: "everything is white"). Light only, as today. Built with the existing UI pieces; the prototype's weekly bars may stay hand-drawn or use the chart component already in the app.

**The address** holds `source` (as today, #32), `tab` (`new` or `follow-ups`; none is the Contact list) and `lead` (the caller number). An unknown value of any of them falls back to the default, as `source` already does. Picking a Source on the People by Source panel sets `source`, and the band, analytics and list then count that Source's people only; "All" clears it. This replaces the Source chips above today's table.

**Recordings.** The app doesn't hold recording copies yet, and CallSling's link asks for a CallSling sign-in. Each answered call with a recording URL shows "Open recording in CallSling"; the place the inline player goes is kept so the stored-recordings effort only fills it.

**Raw record.** Each call in a Lead has "Everything CallSling sent" folded under it, with its earlier deliveries, reusing what the details panel shows today. The current call table and details panel are replaced on this view; Unassigned keeps using them.

**Where this comes from** takes over the Channels panel's content (linked companies, their numbers and Sources, link to the CallSling page) and adds a count of the Client's calls per feed. Today every Message comes from the webhook, so it says so; the relay adds its own line when it lands.

**No schema change, no new edge function.** Everything is computed from what the app already stores and reads. Nothing ships to Lovable Cloud beyond the code.

**The prototype stays on its branch**; nothing from `src/prototype/` is merged. Its pieces are reference for the build.

## Testing Decisions

- **Good tests check what someone sees from what is stored:** given these calls, this Lead is Never reached and its row says this; given these deliveries, the page shows these numbers. Not how the module is put together inside.
- **Seam 1: the new module**, in vitest, with a fixed `now`, on the pattern of `routing.test.ts` and `messages.test.ts` (made-up deliveries from `src/test/fixtures/deliveries.ts`, never real data). Cases:
  - one caller's calls make one Lead; two callers make two; a call with no caller number is its own Lead;
  - missed, missed, answered → Reached; answered, missed → Follow-up; answered, answered → Follow-up; missed, answered, missed → Follow-up; missed only → Never reached; an empty status alone → Never reached, counted as a call but neither answered nor missed;
  - a Lead answered before the period and calling in it is a Follow-up and appears in the list; a Lead whose latest call is older than 30 days doesn't appear;
  - New counts only Leads whose first call is in the period;
  - the headline counts add up to people who called;
  - the list is latest call first, grouped by Central day, with a call just after midnight Central landing on the right day;
  - the sentence for one call, several, missed only, and answered with a length;
  - people by Source counts each Lead once, under its latest call's Source, with its never-reached count; an unlabelled number is its own Source;
  - calls per week puts calls in the right week and gives 26 weeks with empty ones as zero.
- **Seam 2: the page**, in Playwright over the fake backend (`e2e/dashboard.spec.ts`, `e2e/fake-backend.ts`), with the browser clock fixed. Per Stefan's rule for anything a rep sees (#14), one run with a screenshot of each step, saved for the ticket: open a Client → the band and analytics → the contact list → New leads and Follow-ups tabs → a Lead open with every call and its raw record → a Source picked → a phone-width view with a Lead open → a Client with nothing connected.
- Typecheck, lint, `vitest run` and the Playwright run pass before each push to `main`.

## Out of Scope

- **Outcome:** whether a Lead became a Job, from the Client's Jobs CRM, and Matches (#34). The slot only.
- **What the calls say:** transcription and reading out name, address and request. The slot only.
- **Storing recordings and an inline player:** waits on a recording link we can download without a CallSling sign-in.
- **The CallSling API relay** (webhooks as the main path, the API as catch-all and history, #24): its own spec. Until it lands the app holds calls since 17 Oct 2026 only, so New and "Called N times since" reflect what the app has seen.
- **Texts** (#25): they'd join a Lead by phone number; the states are defined on calls for now.
- **Who counts as the same person beyond the phone number** (#8).
- **A custom date range,** and reaching a Lead whose latest call is older than 30 days.
- **Contacting anyone** from the dashboard: calls, texts, email, blocking. A Client-facing iOS app that calls and texts through CallSling is parked, far future.
- **Changes to the agency view, the CallSling page or Unassigned.**
- **A client login and Client-facing reports.**
- **Dark mode.**

## Further Notes

- **Known limit (Stefan):** Reached only sees answered calls through CallSling. A call the Client returns from its own phone isn't seen, so Never reached can include people the Client did call. Only calls back through the tracking number, or the Jobs CRM read, close that.
- **Which status to trust is open with CallSling:** call 43338422 came by webhook as `completed`, 25 s, while the portal and API say `Missed`, 0 s (#24). The view shows the status of the version it shows; if the relay brings a second version of a call, which one wins is the relay's decision.
- **Glossary gap:** Reached, Follow-up and Never reached are new terms for a Lead's state. Proposed for `GLOSSARY.md` under Lead, worded from Stefan's decisions above, with Stefan's go.
- The prototype's variants B, D and E stay on the branch as reference; A and C were dropped.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

