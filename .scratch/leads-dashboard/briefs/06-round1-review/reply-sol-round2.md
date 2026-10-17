**Status: complete.**

Yes, your criticism is justified. Claude kept treating the whole dashboard design as the next decision after you had narrowed the priority to **showing CallSling records first, then filtering**.

My earlier review’s form and chat follow-ups belong to completing ticket 06. They should now wait.

**What is wrong with the questioning**

- **Order:** you repeatedly said “CallSling imported” and “one step at a time.” Claude still asked about unfinished forms, newsletters and chat transcripts. Its own page says CallSling needs nothing further from 06’s open questions, then lists unfinished forms under “Waiting on you.” Those questions should not block this step. [Page:317](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/pages/overview.html:317), [page:336](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/pages/overview.html:336).
- **Number:** seven questions plus an open-ended question about contacting people creates several simultaneous decisions. Your latest answer supplies the sequence: display first, spam filtering later, basic forms later.
- **Abstraction:** “Should the dashboard ever contact people itself?” asks you to decide an unlimited future. A useful question would name a particular situation, recipient and consequence when that feature becomes relevant.
- **Terms:** “Ridge” needed an explanation. **It is the chatbot’s name on Trake Construction’s website**; the recorded button says “Ask Ridge.” It is not a different company or a misspelling of Trake. Claude should answer that factual question directly. [Research:58](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/research/04-chats-on-client-sites.md:58).
- **Repeated confirmation:** it was reasonable initially to flag that starting development changed the older “finish the map first” plan. Your repeated direction settles the priority. However, **“just do the GitHub thing for now” limits the immediate task**; it does not approve every database, webhook, test-call and paid-transcription step on the page. [Original sequencing](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/map.md:13), [proposed steps](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/pages/overview.html:318).
- **Ownership:** research-file organisation would ordinarily be Claude’s implementation choice. The page, however, reports that you previously asked to gitignore those files. Claude must respect an explicit instruction or clarify a necessary conflict. Its preferred approach—and agreement from Sol—does not replace your instruction. Form requirements, visibility and automatic contact remain your decisions, but can wait until their consequences matter. [Page:341](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/pages/overview.html:341), [working agreement](C:/Users/Anon/.claude/CLAUDE.md:203).

**What the latest message settles**

| Question | Current position |
|---|---|
| **1. Start with CallSling before finishing the map?** | **Priority settled:** CallSling comes first. **Immediate action:** GitHub work first, as your latest message specifies. No need to repeat the map-versus-build question. |
| **2. Unfinished forms retained with no follow-up?** | **Deferred.** Wanting basic forms without multiple steps does not settle every unfinished-record policy. The earlier “for compliance, probably not” remains tentative; the ticket itself says its interpretation is unconfirmed. [06:78](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/issues/06-what-a-message-looks-like.md:78). |
| **3. Commit research or gitignore it?** | The reported GitHub task is requested. **The retention choice is not explicitly answered** by “do the GitHub thing.” Follow the earlier instruction if clear; do not infer that it was reversed. |
| **4. Required form fields?** | **Unanswered and deferred.** “Basic” and “single-step” describe the form experience, not which fields are compulsory. |
| **5. Keep suspected junk for rescue?** | **Answered for the first CallSling view:** keep and display everything; filtering comes later. This also settles the earlier uncertainty about whether retained blocked calls appear in that view. A future rescue workflow remains undecided. |
| **6. Include newsletter/download sign-ups?** | **Unanswered and deferred.** “Everything” is immediately qualified by “for CallSling”; it should not silently expand every other Channel. |
| **7. Read the full Ridge conversation?** | Explain what Ridge is now. **Transcript behaviour remains unanswered and deferred.** |
| **Dashboard contacting people itself?** | **Outside the first viewing step.** No permanent “ever” decision is needed now. |

None of the unresolved form, newsletter or chat questions must be answered before preparing the CallSling viewing step.

There are only conditional questions worth raising, individually, when their answers affect the next action:

- **Before putting research on GitHub against the reported earlier instruction:** “Do you still want the research files kept off GitHub?” My recommendation is to follow that earlier instruction unless you change it.
- **Before committing to live updates:** “Should the first version show past calls only, or should new calls appear automatically too?” My recommendation is past calls first, given your request to proceed one step at a time.

Neither needs to become another questionnaire. Paid transcription and real test calls need concrete proposals when reached; they do not prevent preparing a list from existing records.

**Campaign names: a distinction to preserve, not a reason to reopen the interview**

“Display everything, categorised by campaign name” is workable. The danger is assuming that a campaign name is always the business’s identity.

The records distinguish companies and campaigns:

- Flying Cow’s campaign is called **“WB Roofing.”**
- RoyalBully Agency has its own lines; other listed companies are not all current Clients.
- Ticket 07 says the configuration ties a **CallSling company to a Client**.
- The saved API specification gives campaigns separate `campaign_id`, `company_id` and `campaign_name` fields. [01:120](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/issues/01-callsling-calls-and-texts.md:120), [07:49](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/issues/07-client-config.md:49), [API specification:1149](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/research/01-callsling-api-doc.json:1149).

That does **not** establish a campaign-to-company mismatch for every record. It establishes that the concepts should not be collapsed.

I would raise it in one short statement:

> “Yes, grouping by the CallSling campaign names answers the display question. One detail from the records: Flying Cow appears as ‘WB Roofing.’ I recommend showing the original campaign labels and retaining their company association, including Royal Bully’s own records.”

The older phone rule—no number on two websites—does not require one number per company. Multiple numbers therefore need no new questionnaire. [07:46](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/issues/07-client-config.md:46).

“Everything” also needs honest coverage reporting. The **910 calls** were observed within **1 April–16 October**, with All Campaigns selected. That is not proof of complete account history. The CSV was not downloaded, webhook payloads remain unproven, and older stored recording links can have expired. These are verification tasks for Claude. [01:178](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/issues/01-callsling-calls-and-texts.md:178).

**What “read-only” most plausibly means**

My strongest interpretation is: **the first dashboard lets staff inspect CallSling records, without acting on enquiries; spam handling follows later.** That fits “just display everything first.”

Several meanings remain distinct:

| Reading | Consequence |
|---|---|
| **Staff can only view the dashboard** | Importing and storing records can still happen. Editing classifications, sending messages and changing settings are deferred. |
| **The integration only reads CallSling** | Reading records fits. Saving a webhook URL changes CallSling settings, even though its eventual purpose is receiving data. |
| **Only a historical snapshot for now** | No live feed is needed for the first version. This is a sequencing choice that “read-only” alone does not settle. |
| **This review run changes nothing** | This is your explicit fixed rule for me. It prohibits GitHub, repository, dashboard and CallSling changes during this review. |

The distinction matters before activating a live connection or introducing actions. It does not prevent reviewing the data and preparing the initial viewing design.

Also, “read-only first” does not erase the older ambition for editable configuration and DNS management. It narrows the current step. Ticket 07 still records that broader ambition. [07:39](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/issues/07-client-config.md:39).

**Evidence and limits**

The supplied speech and file contents are the evidence; my reading of “read-only” and the intended boundary of “everything” are interpretations. “For compliance” has not been verified as a legal requirement.

I checked the current map, tickets 01/06/07/09/10, the overview HTML source, glossary, issue-tracker guidance, relevant chat research and company/campaign schema passages. I did not render the page or recheck live CallSling, GitHub or databases. No tests ran, no files or accounts changed, and no browser tabs were opened.

My recommendation is to finish the requested GitHub task under the existing file-handling instruction, then return with one concrete proposal for the CallSling view. The other Channels’ questions should remain parked.