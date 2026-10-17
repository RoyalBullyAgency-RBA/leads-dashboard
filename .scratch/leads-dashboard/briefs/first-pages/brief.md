# What is Stefan asking for next on the leads dashboard?

## Situation

Stefan (they/them in this brief) runs Royal Bully Agency's internal work with agents. This repo
(the working directory) is the Royal Bully leads dashboard: an internal app, staff-only, that
will hold every Client's leads and each Client's config. It is a Lovable project two-way synced
with GitHub on `main`. **Nothing is built yet**: `src/` is Lovable's empty TanStack Start
scaffold (shadcn/Tailwind), with one "coming soon" route at `src/routes/index.tsx`.

Read first: `AGENTS.md`, `GLOSSARY.md`. The architecture is being mapped as decision tickets
(GitHub issues, exported to `.scratch/leads-dashboard/briefs/first-pages/` because you have no network):

- `issue-12.json`: the map (destination, settled decisions, what's not yet specified, out of
  scope). Note "Building is separate and starts after the map" and "The screen a rep uses ...
  A prototype for Stefan to try once the shape is settled."
- `issue-6.json`: what every Channel hands the app. Its last comment (2026-10-17) records
  Stefan's current priorities: read-only first, spam filtering second, CallSling first, show
  everything grouped by CallSling campaign name.
- `issue-7.json`, `issue-11.json`: client config, site switch-over (still open).
- `issues-list.json`: all tickets and their state.

Working agreements that apply (from Stefan's global rules):

- Stefan owns scope and behaviour (what a rep sees, in what order, what happens). The agent
  owns implementation and the look (spacing, type, styling); Stefan reacts to the look after.
- Behaviour arrives as a prototype Stefan tries for 10–15 minutes, not a questionnaire. Only an
  accepted workflow gets built for real.
- Stefan dictates by speech-to-text; read for intent.
- Available skills are in `.agents/skills/` (e.g. `prototype` with `UI.md`, `grill-with-docs`,
  `wayfinder`, `to-spec`); `ask-matt` is the router over them.

## Stefan's words, in order (2026-10-17, verbatim)

1. (via `/ask-matt`) "Um, what's next in the roadmap? First things first is I'd like a I'm not
   sure how the page structure would go. I'm not sure if this would be a prototype, but like
   the landing page and such, and the login, and the design structure. I'm not really sure, but
   I want it to look good first and foremost."
2. "not really a landing page. Though but like some initial page that is presentable. And then
   the user can log in. Create accounts. And such."
3. (after the agent replied with a proposal) "I mean, if it's landing, then go for it. But I'm
   not entirely sure. Consult with Saul on what I'm trying to do. For both of you."
   ("Saul" is you, Sol.)

## What I need from you

An independent reading, without seeing the other agent's proposal:

1. What is Stefan trying to get, in plain terms? What are they unsure about?
2. What should the next piece of work be, and through which skill or route? Does it fit the
   map's rule that building starts after the map, and the CallSling-first, read-only priority?
3. Concretely, what should it contain: which pages or screens, what flow between them, what
   data (real or fake), and where it should live (branch, Lovable, local)?
4. Which decisions in it are Stefan's (scope or behaviour) and need their answer or reaction,
   and which the agent should just make? For any of Stefan's, give the options by their
   consequence for a rep and recommend one.
5. Anything in the records that conflicts with what they seem to want, or that they may be
   forgetting.

Keep it short and concrete. Cite files or issue numbers for facts.
