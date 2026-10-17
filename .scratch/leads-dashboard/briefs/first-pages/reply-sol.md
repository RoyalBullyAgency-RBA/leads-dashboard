**Status: complete.** This is an independent reading of the supplied records; the recommendations below are proposals.

1. **Stefan wants a presentable beginning to the staff app:** somewhere that looks intentional, lets staff get access, and leads into their work. They are unsure what that beginning should be called, which screens it needs, and whether to explore it through a prototype. Their wording does **not establish a public marketing site or open registration**. That is my interpretation of quotations 1–3; staff-only access is already settled in [#12](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/12).

2. **Next: a small `/prototype` UI experiment covering the entrance and first CallSling screen.** Use three structurally different visual treatments, switchable with `?variant=`, following [UI.md](C:/Users/Anon/Code/Work/leads-dashboard/.agents/skills/prototype/UI.md:38). Give Stefan a 10–15 minute trial; capture their accepted workflow before `/to-spec` and implementation.

   This would bring design exploration forward: #12 places the rep-screen prototype after the shape is settled, and its latest comment records **CallSling → spam filtering → maybe initial UI**. Stefan’s new request suggests reconsidering that order, but does not settle it. Recommend one compact experiment that includes CallSling, while keeping production work behind the map/spec gate. ([#12’s latest comment](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/12#issuecomment-6234143057))

3. **Proposed contents and location:**

   - **Flow:** branded staff sign-in ↔ account-creation/activation mock → CallSling calls-and-texts view → record detail → back.
   - **First working screen:** everything grouped by CallSling’s campaign name, retaining company identity; blocked and suspected-junk records remain visible. This is settled, including Flying Cow’s campaign being “WB Roofing.” ([#6](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/6#issuecomment-6234009823))
   - **Data:** clearly labelled synthetic calls/texts with representative density and edge cases. Simulate access screens in memory; mark unverified fields as assumptions. Real historical CSV intake is a separate functional step recorded in #12.
   - **Home:** local preview on `prototype/first-pages`, with an obviously named TanStack prototype route. Preserve the experiment on that branch. This follows the [prototype rules](C:/Users/Anon/Code/Work/leads-dashboard/.agents/skills/prototype/SKILL.md:19); `main` syncs to Lovable, so it is unsuitable for this experiment. ([AGENTS.md](C:/Users/Anon/Code/Work/leads-dashboard/AGENTS.md:17))

4. **Stefan’s decisions—present these concretely, then get their answer or reaction:**

   | Decision | Consequence and recommendation |
   |---|---|
   | Prototype now, or retain the recorded order? | Now provides early design confidence but takes time from CallSling delivery. **Recommend the compact combined prototype.** |
   | Separate welcome page, or sign-in as the opening page? | A welcome page adds a step before work. **Recommend a presentable sign-in page with brief welcome copy.** |
   | Invitations, approval-based registration, or immediate self-registration? | These determine who can obtain staff access and how much administration is needed. **Recommend invitations with account activation**, subject to Stefan’s answer. |
   | Record detail alongside the list, or on another page? | Alongside preserves browsing context; another page gives more room. **Prototype alongside first and let Stefan react.** |

   The agent should choose typography, spacing, colours, components, code structure, and technical wiring. Information order and navigation remain proposed behaviour until Stefan accepts them.

5. **Constraints worth remembering:** client login and reports are deferred; editable Client config remains unresolved in [#7](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/7); form intake still has conflicting facade/direct routes in [#11](https://github.com/RoyalBullyAgency-RBA/royal-bully-leads/issues/11#issuecomment-6234142768). Keep those outside this experiment. CallSling records should be presented as **Messages**, since some are junk rather than Leads. ([GLOSSARY.md](C:/Users/Anon/Code/Work/leads-dashboard/GLOSSARY.md:14))

**Checks and coverage:** read all four supplied issue exports, all 13 ticket states (8 open, 5 closed), repository guidance, routing/prototype instructions, and the coming-soon route. No other agent’s proposal was read. No live accounts, CSV payloads, runtime, or tests were checked; export freshness remains unverified. No changes were made and no browser tabs were opened.