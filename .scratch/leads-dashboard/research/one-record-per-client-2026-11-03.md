> Copied here on 2026-11-04 with the "A source of truth for each client" map, so this repo
> holds it. It cites royal-bully-ops' ADR 0002 and phone-provider tickets. ADR 0002, in short:
> each client's numbers and their A2P registration live in its own subaccount of Royal Bully's
> Twilio, and GHL sits on top, linked one-to-one.

# One record per client: how others do it, where facts come from, and A2P under GHL

Research for work-overview ticket 01 (`../issues/01-research-one-record-per-client.md`),
2026-11-03. Web sources only, read-only; nothing in Twilio, GHL or Vapi was touched. Vendor blogs
are marked as such; where a source's date was shown it's given.

## 1. How others solve "one record that feeds everything"

### The standard vocabulary: master data management styles

Master data management (MDM) names four ways to keep one authoritative record (a "golden record")
of something like a customer, and they differ in **where authority sits and whether changes flow
back** to the other systems
([Stibo](https://blog.stibosystems.com/4-common-master-data-management-implementation-styles),
[Profisee](https://profisee.com/blog/master-data-management-implementation-styles/), both vendor
blogs; definitions vary slightly between vendors):

- **Registry:** the source systems stay authoritative; the hub holds only ids and
  cross-references and never writes back.
- **Consolidation:** data is copied into the hub and cleaned into one record, mainly for reading
  and reporting; the source systems are never written to. Described as the usual starting point.
- **Coexistence:** the golden record is mastered in the hub and synced out to the other systems,
  which keep their own operational data. Described as the usual mature target.
- **Centralized (transaction):** the hub is the only system of record; everything reads and
  writes through it. Most control, hardest to adopt.

Vendors agree programs start light (consolidation) and move heavier, and that mixing styles per
kind of data is normal.

### What the platforms Royal Bully already uses offer

- **GHL has a per-sub-account Business Profile** with a *friendly name* (what custom fields show in
  messages and workflows) separate from a *legal business name* ("used in any future compliance
  registration") ([HighLevel: Business Profile Settings](https://help.gohighlevel.com/support/solutions/articles/48000982605-company-settings)).
  That's the same split as Leads Dashboard's new glossary terms, Legal business name and Public
  business name.
- **GHL Custom Values feed GHL's own Voice AI prompts** as merge fields filled at call time, e.g.
  `{{location.name}}`; facts the agent answers from go in a Knowledge Base instead
  ([HighLevel: Custom Values in Voice AI prompts](https://help.gohighlevel.com/support/solutions/articles/155000004690-how-to-use-custom-values-in-voice-ai-agent-prompts),
  modified June 2026). This is "GHL as the hub". It only reaches GHL Voice AI, and Royal Bully's
  voice agents are Vapi (ADR 0002); Flying Cow won't work in GHL and Trake isn't a GHL client.
- **Vapi fills `{{placeholders}}` in a prompt from `variableValues`**
  ([Vapi: Dynamic variables](https://docs.vapi.ai/assistants/dynamic-variables)). For inbound
  calls a number can have no assistant and a server URL instead: Vapi sends an `assistant-request`
  per call and the server returns an assistant id plus variables, or a whole assistant. The server
  must answer within 7.5 seconds "or the call will fail"
  ([Vapi: Personalization](https://docs.vapi.ai/assistants/personalization)). Variable values can't
  be set in the dashboard.
- **Twilio's ISV model** keeps each client's A2P facts on a Secondary Customer Profile under Royal
  Bully's primary profile ([Twilio: ISV onboarding](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/onboarding-isv-api)).
  Those facts can be written from the app by API (see 3).

### Options for Royal Bully

| Option | Who owns which fact | How a change reaches the platforms | Run cost | Fit for a small agency where Stefan corrects facts himself |
|---|---|---|---|---|
| **A. Registry:** the app only links each Client to its ids elsewhere (Twilio subaccount, GHL location, Vapi assistant, CallSling company) | Each platform owns everything; facts no platform holds (EIN, services) have no home | Not at all; edit each platform by hand | Lowest | Poor: doesn't fix "nobody has the EIN", and correcting means visiting every platform |
| **B. Consolidation (mirror):** the app copies what platforms hold, as the CallSling sync does, and keeps typed facts | The platform owns what it holds (numbers, A2P status, the live assistant); the app owns typed facts | Never pushed; a typed correction is copied into each platform by hand | Low: a sync per platform, already the Leads Dashboard pattern | Good now: matches "source of truth first, mutable later" |
| **C. Coexistence with a publish step:** as B, plus the app builds things from its facts and pushes them on purpose (a voice agent prompt, an A2P submission) | As B; the app also owns each derived config until published | A deliberate "publish" per target, like `publish-belle.mjs`; each platform's state is read back after | Medium: one publisher per target, built only when a target needs it | Best target: one place to correct, nothing changes outside until Stefan publishes |
| **D. Centralized:** the app is the only place to edit and pushes every change automatically | The app owns everything; platforms are treated as outputs | Automatic sync out, on every edit | High: two-way sync and conflict handling for every platform | Poor: a typo goes live everywhere, and it's the size of build that stalled Valhalla |
| **E. GHL as the hub:** Business Profile plus Custom Values | GHL | Custom Values reach GHL's own Voice AI only | Low, but only inside GHL | Poor: the agents are Vapi, two clients aren't in GHL, and A2P for our Twilio numbers isn't filed in GHL |

**For the voice agent specifically**, C has two ways to push facts into Vapi: rebuild the prompt
from the facts and publish a new version (as Belle is published today), or answer Vapi's
per-call `assistant-request` with the facts as variables. The second makes every call depend on
the app answering within 7.5 seconds; the first keeps calls working if the app is down.

**Recommendation:** B now, C one target at a time. Typed facts with their source live in Leads
Dashboard; platform facts are mirrored, never typed; each push out is a deliberate publish with a
read-back, starting with the target that hurts most. For the voice agent, publish a rebuilt prompt
rather than a live per-call lookup.

## 2. Where a fact came from, and collecting facts from clients

- **MDM tools track source per field, not per record.** Each attribute can take its value from a
  different system, with layered tie-breaks: trust score, then source rank, then the source's
  last-updated date; trust can decay over time
  ([Informatica, survivorship slides](https://success.informatica.com/content/dam/informatica-cxp/techtuesdays-slides-pdf/Comprehensive%20Overview%20of%20Data%20Survivorship%20in%20MDM%20SaaS.pdf);
  [Reltio strategies](https://digihub.mastechdigital.com/assets/Reltio/Reltio%20Asset%20Library/04_Match_Merge/RELTIO_Survivorship_Strategies.docx)).
  A human steward can override, and records carry states like draft, verified, published
  ([CentricDXB](https://www.centricdxb.com/insights/golden-record-management-single-source-of-truth),
  vendor blog). Profisee warns that "most recent wins" breaks when batch jobs touch timestamps
  ([Profisee](https://profisee.com/blog/mdm-survivorship/)).
- **The small-agency version:** each typed fact keeps its value, its source (the client said it,
  Michael said it, found at a URL, read from a platform), the date, and who entered it; plus a
  verified/unverified mark, so a fact found on the internet reads differently from one the client
  confirmed. Leads Dashboard's planned History (spec #102: every change with who and when) already
  covers who and when; source and verified are the additions.
- **A2P facts have one hard check: they must match the IRS EIN letter (CP 575) exactly**, legal
  name and address included ([Twilio: Gather the required business information](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/collect-business-info)).
  So for A2P, "found on the internet" isn't enough: the legal business name needs the client or
  their EIN letter as source.
- **Client self-service exists for A2P.** Twilio's Compliance Embeddable is a white-label iframe an
  ISV puts in its own portal; the client fills in their own business details onto their Secondary
  Customer Profile, and the ISV's server starts and tracks each inquiry
  ([Twilio: Compliance Embeddable guide](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/compliance-embeddable-onboarding)).
  Twilio's launch post lists US A2P 10DLC in it as "Coming Soon in Pilot"
  ([Twilio blog](https://www.twilio.com/en-us/blog/products/launches/ISV-Compliance-Embeddable),
  about a month old), so availability is unconfirmed. Relevant to the pinned client form.
- Nothing authoritative turned up on how agencies collect a services list for an AI receptionist;
  in practice it's a knowledge base or prompt (GHL's split of Custom Values vs Knowledge Base above).

## 3. A2P for Royal Bully's Twilio numbers connected to GHL

**Confirmed: registration is filed in Twilio, not GHL's Trust Center.** HighLevel's own article
says a non-LC Phone sub-account sets up its Business Profile and A2P campaign in the Twilio
console, while the Trust Center is for LC Phone; A2P registered in your own Twilio doesn't move to
LC Phone, and moving means registering and paying again. A2P status sits at the sub-account level,
not the number, and HighLevel points you to Twilio's Trust Hub to check a campaign's approval
([HighLevel: Twilio ISV A2P 10DLC / migrating to LC Phone](https://help.gohighlevel.com/support/solutions/articles/48001204027-twilio-isv-a2p-10dlc)).
This agrees with ADR 0002. No source showed GHL displaying A2P status for a Twilio-connected
sub-account; treat GHL as not showing it.

**What Twilio's API exposes:**

- **Brand** (`BrandRegistration`): `status` is PENDING, APPROVED, FAILED, IN_REVIEW or DELETED,
  with a failure reason when FAILED; APPROVED means campaign creation can start; IN_REVIEW is
  manual third-party review, 7+ days
  ([Twilio: BrandRegistration resource](https://static0.twilio.com/docs/messaging/api/brand-registration-resource);
  [changelog, 2021-11-03](https://www.twilio.com/en-us/changelog/new-brand-registration-statuses-and-behavior-in-a2p-10dlc-isv-ap)).
  A Twilio dev-docs mirror also lists DELETION_PENDING, DELETION_FAILED and SUSPENDED; production
  wasn't confirmed, so code shouldn't assume the list is closed.
- **Campaign** (the A2P resource under a Messaging Service, `QE…` sid): `campaign_status`, with
  IN_PROGRESS, VERIFIED and FAILED given as examples, not a full list; plus the TCR campaign id,
  the brand sid and the use case ([twilio-ruby docs](https://www.rubydoc.info/gems/twilio-ruby/Twilio/REST/Messaging/V1/ServiceContext/UsAppToPersonInstance)).
  Trake's read-back of "brand APPROVED, campaign VERIFIED" (phone-provider ticket 01) used these.
- **Secondary Customer Profile** and its Trust Product carry their own review status and an
  evaluation endpoint that names what's missing
  ([Twilio: Create a Secondary Customer Profile](https://www.twilio.com/docs/trust-hub/trusthub-rest-api/api-create-secondary-customer-profile)).

So a client's A2P status can be mirrored per client (option B) from three reads: profile, brand,
campaign.

**Inputs Twilio needs** (Secondary Customer Profile,
[Twilio](https://www.twilio.com/docs/trust-hub/trusthub-rest-api/api-create-secondary-customer-profile);
[Twilio: secondary compliance profiles](https://www.twilio.com/docs/trust-hub/profiles/secondary-compliance-profiles)):
legal business name, business identity, business type, industry, registration identifier (EIN)
and number, regions of operation, website URL; and an **authorized representative** with first
and last name, email, phone, business title and job position (Director, GM, VP, CEO, CFO, General
Counsel). One page says one representative is required, another says two; plan for two. This is
slightly more than phone-provider ticket 04's "a contact person": the person has to hold one of
those positions, and a second may be needed.

## Against ADR 0002

Nothing contradicts it. HighLevel's article confirms its line that Twilio holds the numbers and
their A2P registration and that the Trust Center is LC Phone's. One addition for ticket 04: the
authorized-representative requirements above.
