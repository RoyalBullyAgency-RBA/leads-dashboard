# Follow-up: Stefan thinks Claude is asking the questions wrongly

After your review, Claude re-asked in plain words (round 2), then Stefan answered some, and
Claude re-asked again. Stefan's newest message, verbatim (speech-to-text):

> Um, the priority right now is read-only. Second is spam filtering. Um, right now for the
> forms, I only want like the basic forms where it's not multi-step. But I want to start with
> calls link first. Um, you know what? Just do the GitHub thing for now and then what's Trake's
> Ridge, by the way? I think it's TRAKE construction, no? You might have like mistyped or
> something. I don't know why you say RIDGE
>
> By the way, I want everything, like for now, do everything. We do filtering later, just
> display everything first for the call string. Categorize them, based on like the call string
> campaign name, uh, should that answer your question? Like, let's do things one by one. I feel
> like you're asking it wrongly, no? Or am I incorrect? Do a back and forth between Sol, ask him.

("calls link" / "call string" = CallSling.)

Between your review and this message, Stefan also said, verbatim: "just keep it as a client,
but our own. I just want it the same. Like config and treat royal bully as a client, even
though that it isn't. Like, I want to take everything. And then for Q2, I mean, just keep them
and note them as blocked, but I mean, I don't know how to answer that question. For
compliance, probably not. Just flag the status. But you know what? The first priority is just
getting like callsling imported. like I feel like one step at a time, no?" He also said that in
CallSling "each campaign represents a company" Royal Bully handles, and each campaign has a
phone number.

Claude's latest questions, in the order asked (abridged, recommendations in brackets):
1. Start with CallSling: build that one piece before the map is done? [yes]
2. Unfinished forms: nobody follows up; an unfinished form that arrives is marked unfinished? [yes]
3. Tickets on GitHub: keep research files committed or gitignore them? [committed]
4. Form minimum: name and callback number required, email and description optional? [yes]
5. Suspected junk kept for a rep to rescue? [yes]
6. Newsletter and download sign-ups in the dashboard? [no]
7. Reading a whole chat with Trake's Ridge, including Ridge's replies? [yes]
Plus, for Stefan and Michael: should the dashboard ever contact people itself?

The page Claude made for Stefan is `leads-dashboard/.scratch/leads-dashboard/pages/overview.html`.

## What to answer

1. Is Stefan right that Claude is asking wrongly? Say specifically what is wrong (order,
   number of questions, abstraction level, terms, asking about things not needed yet, asking
   what is Claude's to decide), with evidence from this exchange and the files.
2. Given his latest message, which of the questions above are now answered, which are moot for
   the CallSling-first step, and which (if any) must still be asked before building it? For each
   remaining one, the single plain question you'd ask, one at a time.
3. Anything in "display everything, categorize by campaign name" that conflicts with the
   records (ticket 01's company/campaign facts, ticket 07's 2026-10-17 comment), and how to
   raise it without another questionnaire.
4. What "read-only" most plausibly means here, the readings that differ, and whether the
   difference matters for the CallSling-first step.
