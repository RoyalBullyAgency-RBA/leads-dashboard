# Twilio A2P 10DLC for a Client without an EIN

Status: **done**. Research for [issue #182](https://github.com/RoyalBullyAgency-RBA/leads-dashboard/issues/182), informing [#128](https://github.com/RoyalBullyAgency-RBA/leads-dashboard/issues/128). **All linked external sources were read on 2026-11-10.** This was read-only research: no Twilio changes, GitHub comments or commits.

Local context read first: [Royal Bully's existing filing](twilio-a2p-2026-11-09.md), [ADR 0002 architecture summary](ghl-sub-account-from-facts-2026-11-04.md), and [GLOSSARY.md](../../../GLOSSARY.md). The architecture summary places each Client's Twilio numbers and A2P registration in its own Royal Bully subaccount, with GHL above it. The glossary's Client, Fact, Suggested fact and Confirmed fact meanings apply here; research does not itself confirm a Client's answers. These are local project constraints, not external registration rules.

## Eligibility and the facts to collect

A true US or Canadian sole proprietor without an EIN/Canadian Business Number uses the Sole Proprietor Brand path. Having an EIN requires Standard or Low-Volume Standard registration even if the legal business structure is a sole proprietorship. [Twilio Sole Proprietor FAQ][faq]

No EIN is not sufficient if the Client is actually an LLC, corporation or other registered legal entity: Twilio documents rejection for misclassification. Ask about legal structure as well as tax-ID availability. [Twilio error 30915][entity]

The following are the onboarding questions and differences from Standard. Suggested question wording is an implementation recommendation; the linked sources establish the underlying requirements.

| Fact / question | Sole Proprietor requirement or difference |
|---|---|
| Eligibility: business country, legal structure, EIN status | Confirm US/Canada, true sole proprietor, and no business tax ID. Record an established absence as **None**, with its reason, rather than a missing EIN. [Twilio eligibility][info]; [entity classification][entity]; [Fact definitions](../../../GLOSSARY.md) |
| Proprietor's first and last name | Must identify the proprietor personally; a different Authorized representative is not a substitute. [Twilio business information][info] |
| Proprietor's email | Personal contact information of that proprietor. [Twilio business information][info] Valid domain, non-disposable. [Twilio Console guide][console] Maximum ten registrations using that email across TCR, including other vendors. [Twilio error 30749][email-limit] |
| Contact phone | Still required in the ISV Starter Profile. May be landline, mobile or another well-formed contact number. [Twilio ISV walkthrough][sole] |
| **Proprietor's mobile for A2P verification** | Additional to the contact phone: a real US/Canadian carrier mobile, excluding VoIP/Twilio/other CPaaS numbers. [Twilio Sole Proprietor FAQ][faq] The same eligible mobile may fill both phone roles. [Twilio ISV walkthrough][sole] |
| Mobile's previous A2P registrations | Maximum three Sole Proprietor registrations across TCR, including other vendors. Ask about previous use before submitting. [Twilio error 30750][mobile-limit] |
| Business mailing address | Recipient name, street, optional second line, city, state/province, postal code, country. [Twilio business information][info] US/Canadian address; a PO Box is expressly allowed in the ISV guide. [Twilio ISV walkthrough][sole] An address may appear in ten TCR brand registrations, including other vendors. [Twilio Console guide][console] |
| Name to register | `brand_name` replaces Standard's EIN-matched `business_name`; normally the proprietor's first and last name. [Twilio business information][info] **DBA acceptance is disputed in Twilio's own docs; see unresolved questions below.** [Twilio name rejection guidance][name] |
| Business industry | Sole Proprietor uses optional `vertical`, rather than Standard's `business_industry`. [Twilio business information][info] |
| Owner ready to verify | Arrange access to their mobile and their consent to the OTP request before filing. The Console explicitly collects OTP consent. [Twilio legacy Console guide][legacy] |

The documented Sole Proprietor information set does **not** collect an SSN as a replacement EIN, nor list date of birth or an identity-document upload. This is a reading of the A2P requirements, not a claim about every separate Twilio account identity check. [Twilio business information][info]

### Standard inputs this path drops or replaces

The Sole Proprietor recipe uses `starter_customer_profile_information` and `sole_proprietor_information`. [Twilio ISV recipe][sole] Compared with Standard, it drops EIN/registration-identifier, EIN-matched Legal business name, `business_type`, `business_identity`, `business_regions_of_operation`, `website_url` and `social_media_profile_urls` as brand-profile inputs; representative `business_title`, `job_position` and optional second representative; and `company_type`, applicable stock exchange/ticker and public-company authentication contact. Industry becomes optional `vertical`. This compares the two documented input sets. [Standard ISV recipe][standard]; [Sole Proprietor input set][info]

These are brand/profile differences, not permission to omit the Client's website or consent evidence from its campaign. [Standard profile inputs][standard]; [campaign website requirements][website]

Do not offer Standard versus Low-Volume Standard as a no-EIN workaround. Sole Proprietor is a separate path; in the API its Brand type is `SOLE_PROPRIETOR`, and its only campaign use case is `SOLE_PROPRIETOR`. [BrandRegistrations API][brand]; [UsAppToPerson API][campaign]

## ISV subaccount registration and the owner's part

**Yes, Royal Bully can register on the Client's behalf inside its subaccount.** Twilio's preferred ISV architecture #1 is one customer per subaccount, with that customer's profile, brand, campaigns and Messaging Services under that subaccount. Console and API onboarding are supported; the Console requires selecting the correct Secondary Customer Profile. [Twilio ISV architecture and onboarding][architecture]

Royal Bully needs an approved primary business profile before creating secondary profiles, with Business Identity `ISV Reseller or Partner`. [Twilio profile requirements][profiles]; [ISV prerequisites][standard] Submit the actual Client's identity, not Royal Bully's owner/contact data. [Twilio ISV onboarding][architecture]

The **owner must reply YES** to the SMS from `+1 915 278 2000`. The first request is automatic; expiry is 24 hours, with API retriggering available. Require `status=APPROVED` **and** `identity_status=VERIFIED`. TCR may expire unverified registrations after 30 days. [Twilio ISV steps 3.1–3.2][sole] Recommendation: keep OTP request/expiry and verification status as registration state, separate from the mobile Fact.

## Limits

| Limit | Published rule |
|---|---|
| Brands/campaigns/numbers | One Sole Proprietor campaign per brand; one sending 10DLC number per campaign. [Twilio Sole Proprietor FAQ][faq] |
| Multiple numbers in the Messaging Service | Twilio randomly registers one; adding other numbers later does not verify them. Prepare the service with only the intended sender. [Twilio Console warning][console] |
| General throughput summary | Twilio's comparison calls it **1 MPS** and describes approximately **3,000 SMS segments/MMS per day to the US**, derived from the T-Mobile limit. This is not a promise of a separately enforced 3,000-message daily allowance. [Twilio comparison][comparison] |
| T-Mobile daily cap | **1,000 message segments/day**; the daily-limit article's table counts SMS segments plus MMS. Brand-level limits are shared across platforms; reset is midnight US Pacific time. Exceeding the limit returns undelivered error `30023`. [Twilio T-Mobile limits][tmobile] |
| AT&T | SMS **0.25 MPS / 15 per minute**; MMS **0.5 MPS**. [Twilio throughput table][throughput] |
| T-Mobile / Verizon | SMS **1 MPS per number** for each network; MMS **0.5 MPS** each. [Twilio throughput table][throughput] |
| Other minor US carriers | **1 MPS**. [Twilio throughput table][throughput] |
| Trust Score | No secondary vetting or Trust Score for Sole Proprietor; throughput is fixed by the use case. [Twilio throughput guide][throughput] |

Twilio's carrier table totals **2.25 SMS MPS** across AT&T, T-Mobile and Verizon, despite its nearby general **1 MPS** statement. Preserve the carrier-specific figures and fetch the campaign's returned `rate_limits`; do not promise one universal aggregate rate from these inconsistent summaries. [Twilio throughput guide][throughput]; [campaign response properties][campaign]

## Fees and elapsed time

All figures below are USD. Use the pricing page's rates effective August 1, 2025, rather than the comparison article's older $4/$44 values. [Twilio pricing][pricing]; [older comparison figures][comparison]

- Sole Proprietor Brand: **$4.50 once**, with no secondary vetting. [Twilio pricing][pricing]
- Campaign vetting: **$15**, including Sole Proprietor campaigns; recurring Sole Proprietor campaign: **$2/month**. Initial registration total is therefore **$19.50**, plus the recurring fee. [Twilio campaign vetting FAQ][vetting]
- Messaging usage and carrier fees are additional; registration is not an all-inclusive messaging price. The Brand fee is charged when created with TCR even if identity is still unverified. [Twilio pricing][pricing]

Brand approval normally takes a few minutes after OTP confirmation in the new Console guide. [Twilio Console guide][console] Profile validation can require 24 hours or longer, and manually reviewed Brand submissions can take multiple business days. [Twilio troubleshooting][troubleshoot]

For campaigns, Twilio's specific Sole Proprietor rejection guidance says **hours to days**. [Twilio error 30914][name] The legacy Sole Proprietor guide instead quotes **up to five business days for standard use cases**, with support follow-up after ten days. [Twilio legacy guide][legacy] The throughput help page carries a general **5–10 days** submission-backlog notice. These are estimates with differing scope, not a guaranteed Sole Proprietor SLA. [Twilio throughput help][throughput]

## Moving to Standard / Low-Volume Standard later

It is supported, but **not an in-place brand-type upgrade**: create a separate Customer Profile, Brand and Campaign. The business needs the tax ID required by the destination path. [Twilio transition guide][transition]; [Standard ISV guide][standard]

New registration fees apply: **$4.50 + $15 = $19.50** for Low-Volume Standard, or **$4.50 + $41.50 secondary vetting + $15 = $61** for Standard. These are calculated from Twilio's new-registration fee schedule, not a separately advertised upgrade price. Recurring fees depend on campaign use case; Low Volume Mixed is **$1.50/month**. [Twilio vetting fee table][vetting]

The existing sender number can be transferred after the new campaign is verified. Reusing the existing Messaging Service instead requires deleting its Sole Proprietor campaign and blocks traffic while the replacement is unverified. A new Messaging Service allows preparation before moving the sender; account for its opt-out/settings differences. [Twilio transition guide][transition]

## Effect on #128's build order

Recommended order remains **Client Twilio subaccount → A2P opt-in pages live → A2P registration**, with the registration stage expanded as follows. The subaccount placement follows Twilio architecture #1; website-based consent must be reviewable at campaign submission. [Twilio architecture][architecture]; [website requirements][website]

1. Collect Confirmed facts for eligibility and owner identity, plus the actual mobile. Check declared prior registrations, intended traffic and the single sender requirement before paying. This is a proposed dashboard guard based on the requirements above, not a new Twilio API step. [Fact definitions](../../../GLOSSARY.md); [Sole Proprietor requirements][faq]; [Console registration limits][console]
2. Publish the Client's opt-in flow, privacy policy and terms before submitting its campaign. Since **June 30, 2026**, API requests must include separate **`PrivacyPolicyUrl` and `TermsAndConditionsUrl`** parameters with public URLs. URLs merely embedded in `message_flow` are not the complete current request. This applies to new campaigns generally, not only Sole Proprietor. [Twilio dated change notice][urls]; [missing-policy error 30933][policy]; [missing-terms error 30934][terms]
3. Starter Profile → Sole Proprietor Trust Bundle → Brand → owner replies YES → verified identity → Messaging Service/campaign → manual approval → registered sender. Recommended sequence follows the detailed ISV walkthrough. [Twilio ISV walkthrough][sole]

The walkthrough's opening permits pipelining, but its detailed Brand step requires verified identity before continuing. Recommendation: retain that verification gate. [Twilio ISV walkthrough][sole] Pages must precede the **campaign**; profile/brand preparation could overlap page work without reversing #128's overall order. [Campaign website requirements][website]

Campaign facts still include purpose/description, all opt-in methods and evidence, **2–5 sample messages**, embedded-link/phone flags, and opt-in/out/help messages and keywords where applicable. Sole Proprietor changes the brand path and fixed use-case value; it does not waive consent review. [Twilio campaign API][campaign] The new URLs must be sent even though the API schema still labels them optional. [API schema][campaign]; [dated requirement][urls]

Royal Bully's April 2026 filing is a useful content example, but it predates the URL-parameter requirement; its `LOW_VOLUME` use case and EIN/company profile objects must not be copied as the Sole Proprietor request. This is a comparison of the local snapshot with the current sources. [Local filing](twilio-a2p-2026-11-09.md); [Twilio change notice][urls]; [Brand types][brand]; [campaign use cases][campaign]

## Questions primary sources do not settle

- **DBA/public-name eligibility:** business-information docs expressly accept a DBA as `brand_name`; error 30914 instead instructs DBA operators to use Standard and requires the campaign identity to match the individual's name. I could not reconcile these. Collect proprietor identity and Public business name separately; clarify with Twilio before filing a differently named DBA. [Twilio business information][info]; [Twilio error 30914][name]
- **Exact SLA and aggregate throughput:** the conflicting estimates and 1-versus-2.25 MPS statements above prevent a single guaranteed figure. Carrier caps and separate review states are documented. [Twilio throughput][throughput]; [Sole Proprietor timing][name]; [legacy timing][legacy]
- **Upgrade credits/refunds or special transition discounts:** the transition guide prescribes new objects but does not state a credit/refund. The fee totals above use new-registration prices; they are not a verified account-specific quote. [Twilio transition guide][transition]; [fee table][vetting]
- **Retry charges:** the campaign vetting FAQ warns that resubmission may incur charges; error 30914 says resubmitting the same campaign incurs no new vetting fee. Do not promise unlimited free retries without clarification. [Twilio vetting FAQ][vetting]; [Twilio error 30914][name]
- **Address reuse:** the Console guide permits ten registrations per address; error 30747 instead calls for an address unique to the Sole Proprietor Brand. I could not reconcile that stricter error guidance with the ten-use rule. [Twilio Console guide][console]; [Twilio error 30747][address-limit]

No live Client eligibility, mobile reuse count, or Royal Bully account-specific permission was tested. This research establishes the documented ISV path, not the outcome of a registration attempt.

## Primary sources

Every source below: **read 2026-11-10**. Twilio's Help Center sometimes returned a JavaScript shell on direct open; its indexed article text supplied the cited passages. No third-party summaries were used as evidence.

[info]: https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/collect-business-info
[entity]: https://www.twilio.com/docs/api/errors/30915
[console]: https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/direct-sole-proprietor-registration-overview-new%20experience
[sole]: https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/onboarding-isv-api-sole-prop-new
[faq]: https://help.twilio.com/articles/9550596959643-A2P-10DLC-Sole-Proprietor-Brands-FAQ
[standard]: https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/onboarding-isv-api
[brand]: https://www.twilio.com/docs/messaging/api/brand-registration-resource
[campaign]: https://www.twilio.com/docs/messaging/api/usapptoperson-resource
[architecture]: https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/onboarding-isv
[name]: https://www.twilio.com/docs/api/errors/30914
[website]: https://www.twilio.com/docs/api/errors/30922
[comparison]: https://help.twilio.com/articles/4407882914971
[tmobile]: https://help.twilio.com/articles/1260804800549-T-Mobile-Daily-Message-Limits-for-Long-Code-Messaging-with-A2P-10DLC
[throughput]: https://help.twilio.com/articles/1260803225669-Message-throughput-MPS-and-Trust-Scores-for-A2P-10DLC-in-the-US
[pricing]: https://help.twilio.com/articles/1260803965530-What-pricing-and-fees-are-associated-with-the-A2P-10DLC-service
[vetting]: https://help.twilio.com/hc/en-us/articles/11587910480155-A2P-10DLC-Campaign-Vetting-FAQ
[legacy]: https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/direct-sole-proprietor-registration-overview
[troubleshoot]: https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/troubleshooting-a2p-brands/troubleshooting-sole-proprietor-brand-registration-failures
[transition]: https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/transition-sole-proprietor-to-standard-brand
[urls]: https://www.twilio.com/en-us/changelog/a2p-10dlc-campaign-registration-will-require-privacy-policy-and-
[policy]: https://www.twilio.com/docs/api/errors/30933
[terms]: https://www.twilio.com/docs/api/errors/30934
[mobile-limit]: https://www.twilio.com/docs/api/errors/30750
[email-limit]: https://www.twilio.com/docs/api/errors/30749
[address-limit]: https://www.twilio.com/docs/api/errors/30747
[profiles]: https://www.twilio.com/docs/trust-hub/profiles
