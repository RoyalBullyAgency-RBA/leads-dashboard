**Status: partial.** The evidence supports Jobber for Anderson, Housecall Pro for Oak Point, and AccuLynx for Flying Cow Roofing. It does **not** establish every current Client’s jobs CRM. The API contracts are researched; client membership, several CRM mappings, and actual API access remain unresolved.

**Client findings — facts and limits**

| Client | Evidence found | What remains uncertain |
|---|---|---|
| Anderson Plumbing | An October 15, 2025 task explicitly names pulling Anderson’s GetJobber data. [ClickUp task `86achzc43`](https://app.clickup.com/t/9013428377/86achzc43) | Historical use is established; current use and authorization were not verified. |
| Oak Point Heating and Air | Michael’s October 7, 2026 message identifies an Oak Point jobs audit as coming from Housecall Pro CRM. [Message `80130101051709`](https://app.clickup.com/9013428377/chat/r/8ckw04t-13193/t/80130101051709) | Current API entitlement, key and field population. |
| Flying Cow Roofing | The October 9 meeting record describes Michael exporting Flying Cow contacts from AccuLynx. Reports source maps `wbroofing` to AccuLynx. [Meeting record](https://app.clickup.com/9013428377/docs/8ckw04t-34513/8ckw04t-13333); [reports project](https://lovable.dev/projects/1bda8190-f24e-4658-ab0c-8f32c8b24b53), `ClientMatchReportsTab.tsx:790` | Reports source explicitly says the AccuLynx API connection is pending and uses CSV uploads. This is source-code evidence, not a live connection check: `GetJobberTab.tsx:279–301`. |
| Trake Construction, Art Electric & HVAC, Homebase Roofing | Reports roadmap lists their addition and leaves “CRM per new client” unresolved. [Reports project](https://lovable.dev/projects/1bda8190-f24e-4658-ab0c-8f32c8b24b53), `roadmap.md:6,12` | Jobs CRM unknown for each. |
| John’s Roofing | The ops source registry records a GHL sub-account. [sources.md](C:/Users/Anon/Code/Work/royal-bully-ops/docs/agents/sources.md:175) | A GHL account does not establish its authoritative jobs ledger. |
| Trinity Hearing, Adventure Rhyme, The Wedge, Omerta Tattoo, Drainiacs, Nu Sunn Solar | All appear in the repo’s eleven-site coverage table. [spec.md](C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/lovable-email/spec.md:165) | No verified jobs-CRM mapping found in the examined evidence. This does not mean “none.” |
| Over Armor | The earlier audit records them as an active Client despite a draft site. [audit.md](C:/Users/Anon/Code/Work/royal-bully-ops/.scratch/lovable-email/audit.md:245) | Jobs CRM and present membership unverified. |
| San Antonio Plumbing | Nor reported replacing ServiceTitan with Housecall Pro **on its websites**. [Message `80130068131923`](https://app.clickup.com/9013428377/chat/r/8ckw04t-13273/t/80130068131923) | This establishes a website integration change, not necessarily migration of its jobs ledger. |
| Equal Heat and Air; The Plumbing House | Older messages refer to Housecall Pro scheduling links. [Equal Heat](https://app.clickup.com/9013428377/chat/r/8ckw04t-14173/t/80130019157927), [Plumbing House](https://app.clickup.com/9013428377/chat/r/8ckw04t-13933/t/80130019156482) | Historical scheduling evidence only; current membership and jobs systems unverified. |

The roster itself needs confirmation. ClickUp’s [Clients space](https://app.clickup.com/9013428377/v/s/901313846958) displayed 33 folder labels, including agency entities; that is not an established active-client list. A recent [Stefan message](https://app.clickup.com/9013428377/chat/r/8ckw04t-13193/t/80130102328453) asks whether Art Electric, Drainiacs and Nu Sunn are active. Its answer was not verified.

No examined source established a Client whose authoritative jobs system is a spreadsheet or “none.” CSV uploads establish an import mechanism, not the underlying CRM.

**What the APIs provide — documented facts**

These are vendor contracts, not proof that a Client has populated these fields or enabled access.

| CRM | Customer/contact identity | Job, dates, status and money |
|---|---|---|
| **Jobber** | Client ID, personal/company names, primary and multiple phones/emails, billing address and properties. Primary contact fields can be null. | Job ID/number, client and property relationship, status, creation/update, start/end/completion dates. `total`, `invoicedTotal` and payments are distinct monetary concepts. Property address is documented; its nested city field was not independently verified in the current GraphiQL schema. [Official schema overview](https://developer.getjobber.com/docs/) |
| **Housecall Pro** | Customer ID, first/last/company name, email, mobile/home/work numbers, multiple billing/service addresses including city. | Job ID, nested customer, job address, work status, creation/update/start/completion dates and scheduled start/end. Schedule includes UTC and local/time-zone information. `total_amount`, `subtotal` and `outstanding_balance` are separate fields. **Currency and integer-unit semantics were not established by the inspected pages.** [Customer](https://docs.housecallpro.com/docs/housecall-public-api/7599b1ec89338-get-customer), [Job](https://docs.housecallpro.com/docs/housecall-public-api/bbabd67bed1ab-get-a-job) |
| **AccuLynx** | Contact ID, personal/company names, phone/email arrays, mailing/billing addresses. Some values require expansions or separate retrieval. Jobs can have several contacts, with primary-contact relationships. | Job ID/number/name, service address/city, creation/modification and current-milestone date. Milestones include **Lead and Prospect**, as well as Approved, Completed, Invoiced, Closed and Cancelled. Financials provide approved job value and balance; received payments are separate. [Contact](https://apidocs.acculynx.com/reference/getcontact), [Job](https://apidocs.acculynx.com/reference/getjob), [Financials](https://apidocs.acculynx.com/reference/getfinancialsforjob), [Payments](https://apidocs.acculynx.com/reference/getpayments) |
| **GHL** | Contact ID, personal/company names, primary/additional phones and emails, address/city, custom fields and record dates. | Opportunities supply contact/location IDs, pipeline/stage, open/won/lost/abandoned status, creation/update/status dates, forecast dates and `monetaryValue`. **An opportunity’s value and forecast date are not documented completed-job revenue and service date.** [Contact schema](https://marketplace.gohighlevel.com/docs/webhook/ContactCreate/index.html), [Opportunity schema](https://marketplace.gohighlevel.com/docs/ghl/opportunities/search-opportunity) |
| **ServiceTitan — conditional** | Customer name and billing address; phones/emails require customer-contact retrieval. Service address comes from the location. | Jobs supply customer/location IDs, status, creation/modification/completion dates, total and invoice ID. Appointment start/end supply a separate service date. No current Client using it was confirmed. [Job](https://developer.servicetitan.io/docs/apis/tenant-jpm-v2/endpoints/Jobs_Get), [Customer](https://developer.servicetitan.io/docs/apis/tenant-crm-v2/endpoints/Customers_Get), [Contacts](https://developer.servicetitan.io/docs/apis/tenant-crm-v2/endpoints/Customers_GetContactList), [Location](https://developer.servicetitan.io/docs/apis/tenant-crm-v2/endpoints/Locations_Get), [Appointment](https://developer.servicetitan.io/docs/apis/tenant-jpm-v2/endpoints/Appointments_Get) |

| CRM | Authentication and access | Push or poll |
|---|---|---|
| Jobber | OAuth authorization by an administrator **per Jobber account**. [Auth guide](https://developer.getjobber.com/docs/getting_started/) | Read API plus webhooks. Webhooks identify the account/object/event; fetch the record afterward. Delivery can duplicate. [Webhook guide](https://developer.getjobber.com/docs/using_jobbers_api/setting_up_webhooks/) |
| Housecall Pro | Custom integrations use a company API key. OAuth is for official integration partners. MAX is required; admins can issue **Read-only** keys. [Authentication](https://docs.housecallpro.com/docs/housecall-public-api/b87d37ae48a0d-authentication), [API access](https://help.housecallpro.com/en/articles/8505035-api-overview) | Polling and MAX-gated customer/job/payment webhooks. [Jobs](https://docs.housecallpro.com/docs/housecall-public-api/6c97704da8bf3-get-jobs), [Webhooks](https://help.housecallpro.com/en/articles/5683520-how-to-enable-webhooks) |
| AccuLynx | API key per account location/integration; AppConnections access required. Flying Cow’s entitlement was not checked. [Authentication](https://apidocs.acculynx.com/docs/authentication), [AppConnections](https://acculynx.com/appconnections/) | Modified-date polling and job/contact/milestone/financial webhooks. List retrieval can include unassigned jobs; get-by-ID excludes them. [Jobs](https://apidocs.acculynx.com/reference/getjobs), [Webhook documentation](https://apidocs.acculynx.com/docs/webhooks-listener-documentation) |
| GHL | OAuth or a scoped Private Integration token for the relevant sub-account/location. [Private integrations](https://marketplace.gohighlevel.com/docs/Authorization/PrivateIntegrationsToken/index.html), [Opportunity auth](https://marketplace.gohighlevel.com/docs/ghl/opportunities/get-opportunity/) | Search/pagination and contact/opportunity webhooks, including stage/status/value changes. [Scopes and events](https://marketplace.gohighlevel.com/docs/Authorization/Scopes/index.html) |
| ServiceTitan | OAuth client credentials specific to the customer tenant, plus application key. [Auth guide](https://developer.servicetitan.io/docs/getting-started/first-api-call) | Jobs polling/filtering verified. Webhooks remained unverified; searches of official developer documentation found no relevant result. [Jobs filters](https://developer.servicetitan.io/docs/apis/tenant-jpm-v2/endpoints/Jobs_GetList) |

The confirmed existing GHL credential location is `GHL_AGENCY_TOKEN` in `vapi-n8n-ghl/.env`; its value was not needed. Other Clients’ credential locations were not established. [Ops source registry](C:/Users/Anon/Code/Work/royal-bully-ops/docs/agents/sources.md:175)

**What the Lead needs to preserve — implementation inferences**

The following follows from those API contracts and the settled definition of one person per Client. It is a proposed data requirement, not observed app behavior or an accepted matching policy. [Lead definition](C:/Users/Anon/Code/Work/leads-dashboard/GLOSSARY.md:19)

| Preserve | Matching consequence |
|---|---|
| **Client ID**, plus downstream CRM account/tenant/location identity | Prevents matching across Clients or across CRM instances. |
| **Every available prospect phone and email**, retaining original value, normalized representation, type and originating Message | Jobber/HCP expose several numbers; AccuLynx can expose several contacts. One replacement “phone” field loses useful evidence. |
| **Original full name**, name components and company name where supplied | Supports personal/company records and later normalization without destroying the source spelling. |
| **Service address and city/state/postal/country**, separately from billing/mailing address | The APIs distinguish where work happens from where the customer receives bills. |
| **Every Message’s Channel, provider ID, event time, received time and available time-zone/offset evidence** | Makes matching possible for forms, email, calls, texts and chat, including repeated contact and delayed ingestion. The settled architecture already requires retaining every Message. [Map](C:/Users/Anon/Code/Work/leads-dashboard/.scratch/leads-dashboard/map.md:33) |
| **Identity provenance**: visitor-entered, caller number, email sender, or extracted from text/transcript | Keeps an observed identifier distinguishable from a derived candidate. The prospect’s number must remain distinguishable from the Facade number. |
| **Downstream contact/customer/job/booking IDs when obtained** | Supports direct relationship matching and preserves the evidence behind later reconciliation. |

Related CRM records should retain their **original status, separately labelled date meanings, and separately labelled monetary measures/unit/currency**. Collapsing these into one “job date” and one “revenue” would lose distinctions documented above. These can be linked records; they need not all be embedded in the Lead.

Missing identity must remain unknown. Keeping these fields makes matching possible when evidence exists; it cannot guarantee a match for an anonymous chat or a Message without usable identifiers.

**Prior-art finding**

The currently inspected reports source differs from the ticket’s abbreviated matching description:

- “First-time customer” is calculated by counting normalized names in the supplied `jobsRecords`, not by establishing complete customer history: `ClientMatchReportsTab.tsx:906`.
- The city pass uses a symmetric, rounded date difference, so a job can precede the call: `:1056`.
- The purported “date proximity only” pass actually requires a matching phone and a job dated zero to two days **after** the call: `:1088–1120`.
- A further time-of-day pass exists at `:1131`.

These are code observations from the [reports Lovable project](https://lovable.dev/projects/1bda8190-f24e-4658-ab0c-8f32c8b24b53), not tests of deployed behavior. The hypothesis that “one job in this import means a first-time customer” is therefore unsupported.

**Remaining uncertainty and Stefan’s decisions**

The next factual step is to complete a per-Client register: **active as of date, authoritative jobs system, account/location, API entitlement and existing read access**. The present evidence cannot close that register.

Stefan owns these behavior questions:

| Question | Consequence | Review recommendation |
|---|---|---|
| Which CRM status constitutes a reconciled job? | AccuLynx includes pre-sale records; GHL opportunities require a pipeline interpretation. | Explicitly map statuses per Client/system. |
| Which amount counts as revenue? | Approved value, invoiced amount and collected payments can differ. | Name the chosen measure and preserve the alternatives. |
| Which date, window and evidence permit attribution? | City/name/date matches can be ambiguous; import-limited history cannot prove first purchase. | Specify acceptance and ambiguity rules before approving automatic attribution. |

**Checks and coverage**

- Read the named repo glossaries, map, CRM issue, source registry, email spec and audit; searched repo Markdown for CRM/vendor references.
- Inspected ClickUp workspace searches for `Jobber`, `Housecall`, `Acculynx`, `ServiceTitan`, `CRM`, `Trake CRM`, `Homebase`, `Art Electric` and `spreadsheet CRM`; additionally searched Jobber Messages. Read relevant tasks, messages, the Clients space and October 9 meeting document.
- Read selected reports source sections and search results in Lovable. The live reports site required sign-in, so its database-backed client list was not examined.
- ClickUp search totals and exhaustive pagination were not established. All client channels, all 33 folders and the entire reports codebase were **not** audited. The final resumed client-status check also encountered sign-in and stopped.
- No authenticated CRM reads, plan checks, currency-unit checks, webhook delivery tests or matching-accuracy tests were run. Proposed validation is to compare known jobs with their customers, addresses, dates and financial records, including missing identifiers, multiple jobs and ambiguous matches.
- No files or account settings were changed, messages sent, or downloads performed. All research-created browser tabs are closed.

One earlier broad browser snapshot included credential text. Subsequent reads were scoped and redacted; those values are not repeated here.