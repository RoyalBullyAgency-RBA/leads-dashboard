# Royal Bully leads

Every Client's leads in one place, kept by Royal Bully Agency, and each Client's settings for
where those leads go. Definitions here govern dashboard work.

## Clients and their contacts

**Client**:
A business Royal Bully Agency serves, such as Flying Cow Roofing.
_Avoid_: Customer, account

**Inactive Client**:
A Client Royal Bully no longer works for, marked so on its config page and in the Clients list. Its
Messages are still captured and kept, and it stays a Client: marking it active again restores it.
_Avoid_: Archived, deleted, former Client

**Fact**:
Something true about a Client that Royal Bully keeps once and uses wherever it's needed, such as
its Legal business name, EIN or Services list. A fact either is typed in by staff or comes from
the platform that holds it, such as a Client's numbers in Twilio. A fact with nothing in it is
"None yet" if nobody has looked, or "None" if someone looked and there isn't one, with the
reason ("site run by another vendor").
_Avoid_: Field, setting, detail, info

**Suggested fact**:
A Fact found by research, kept with its source and proof (a link to open, or a document), that
nobody at the Client has said yes to yet.
_Avoid_: Unverified, guess, draft

**Confirmed fact**:
A Fact the Client, Michael or a document has said yes to, or a platform has accepted (Twilio
approving an A2P registration confirms the facts it was filed with). Changing its value makes it
a Suggested fact again.
_Avoid_: Verified, approved, checked

**Legal business name**:
The name a Client is registered under, which its EIN letter, A2P registration and other documents
carry, and nothing else, such as "WB Roofing LLC".
_Avoid_: Company name, entity name

**Public business name**:
The name a Client presents itself under to everyone: its site, ads, texts and the voice agent's
greeting, such as "Flying Cow Roofing".
_Avoid_: Stage name, brand name, DBA, display name

**Authorized representative**:
The person at a Client who vouches for its A2P registration, holding one of the positions Twilio
accepts (Director, GM, VP, CEO, CFO, General Counsel). A Client has one, sometimes two.
_Avoid_: Contact person, A2P contact, owner (who may not be the representative)

**Services list**:
The work a Client does, and the work it says no to, that its voice agent answers callers from.
_Avoid_: Offerings, knowledge base

**Sole proprietor**:
A Client in the US or Canada that is a sole proprietorship in law and has no EIN (or Canadian
Business Number), which registers for A2P as a Twilio Sole Proprietor brand: the owner is its own
Authorized representative and approves the registration from their own mobile. It gets one
campaign and one sending number. Both conditions must hold. A business that has an EIN is never a
sole proprietor here, whatever its legal structure, and neither is an LLC, corporation or other
registered entity that has no EIN yet: Twilio rejects that as misclassified. Such a Client
registers as Standard, which needs an EIN. Ask a Client its legal structure as well as whether it
has an EIN.
_Avoid_: Solo, individual, no-EIN client

**Build**:
Something made from a Client's Facts and published to a platform: its Twilio subaccount, its A2P
opt-in pages, its A2P registration, its voice agent, or its GHL sub-account. Each publish is
started by Stefan, then read back from the platform. A build may use Suggested facts, and warns
which ones it used.
_Avoid_: Sync, push, deploy (for a Client site's code)

**A2P opt-in pages**:
The pages on a Client site that A2P reviewers check: an opt-in form with two unticked SMS
consent boxes, terms, and a privacy policy. When the Client site is None, they go on a domain
Royal Bully holds for that Client.
_Avoid_: Compliance pages, legal pages

**Client site**:
A published Lovable project owned by a Client, not Royal Bully's own site or software, that the
public actually uses.
_Avoid_: Project, Lovable site

**Contact point**:
A place on a Client site where a visitor leaves contact details to ask the business for something:
a contact form, a quote or estimate tool, booking, or a chat that asks for a name, phone or email.
Newsletter and download sign-ups are not contact points.
_Avoid_: Input, capture point, form (when the chat or a calculator is meant too)

**Facade email**:
An address a Client site shows visitors whose mail runs through Royal Bully's server, so it can be
tracked; it must never bounce, and it forwards to the Client's Own email. A Client may have more
than one. A shown address that is a placeholder, a typo or on someone else's mail isn't one.
_Avoid_: Custom-domain address, site email

**Own email**:
The inbox the Client actually reads, such as their Gmail; a Client may have more than one. A
Facade email forwards to it.
_Avoid_: Business address, recipient, contact email, personal email

**Facade phone**:
The phone number a Client site shows visitors, owned by Royal Bully (e.g. a CallSling tracking
number) so calls can be tracked. It forwards to the Client's Own phone.
_Avoid_: Facade number, business phone, site phone

**Own phone**:
The phone the Client actually answers, which Facade phone calls and lead texts go to.
_Avoid_: Client's phone, business phone

## Language

**Channel**:
The kind of Message, which is how the person reached the Client: a call, a text, an email, a form
or a chat. A call and a text to the same Facade phone are two Channels.
_Example_: someone finds Flying Cow on Google Maps (Source: its Google Business Profile) and texts
its Facade phone: one Message in the text Channel.
_Avoid_: Entry point, input, contact point (a form or chat on a Client site), CallSling (the tool
behind the Facade phones, not a Channel)

**Source**:
Where the person found the Facade phone, Facade email or contact point they used: search results
for the Client site, its Google Business Profile, an ad, social media. One used in more than one
place can't tell its Sources apart. A Lead's Source is its first Message's; Client replies never set
it. A Lead with no Message takes the Source of the Facade phone the Client first contacted them
from.
_Avoid_: Campaign (CallSling's own grouping), lead source (a Jobs CRM field)

**Message**:
One thing a person sent a Client in one Channel: the call, text, email, form or chat as it came
in. One that came through something Royal Bully owns (a Facade phone, a Facade email, or a
contact point on a Client site) is ours; one read from the Client's own tool is the Client's. It
may turn out not to be someone asking for work: spam (a vendor pitch, a wrong number, a job
applicant, a robocall), or a test or an automated sender. What the Client sends back is a Client
reply, not a Message.
_Avoid_: Contact, touch, submission (for anything but a form)

**Lead**:
A real person asking one Client for work, holding every Message they sent that Client and every
Client reply to them. Someone the Client contacted first from a Facade phone is a Lead too, even if
they never send a Message: they were in touch through Royal Bully. The same person reaching two
Clients is two Leads. Two Messages are certainly the same person only when they share a phone
number or an email; a shared name or address only suggests it, for staff to decide.
_Avoid_: Prospect, enquiry, contact

## Whether a Lead was reached

Each is worked out from the Lead's Messages and the Client replies to them, as the app sees them.
A call the Client returns from its own phone can't be seen.

**Client reply**:
A call, text or email the Client sent the person through something Royal Bully owns, whether or not
it follows one of their Messages. It belongs to the Lead but isn't a Message: Messages only come
from the person.
_Avoid_: Outgoing message, response, call back

**Reached**:
A Lead who has had two-way contact with the Client: an answered call, or a Client reply after one
of their Messages.
_Avoid_: Contacted, called back

**Never reached**:
A Lead who has had no two-way contact with the Client.
_Avoid_: Missed lead, lost lead

**Needs follow-up**:
A Reached Lead whose latest Message (a missed call, a text or an email) is newer than its latest
answered call and latest Client reply, so the next move looks like the Client's.
_Avoid_: Follow-up on its own, waiting on a call back

## The Client's side

Leads are Royal Bully's own record. Jobs are the Client's, read from its Jobs CRM to see which
Leads became work.

**Jobs CRM**:
The system a Client keeps its own work in, such as Housecall Pro, Jobber or AccuLynx, or a
spreadsheet. It belongs to the Client, not Royal Bully.
_Avoid_: CRM on its own (GHL is a CRM too), job system

**Job**:
One piece of work a Client recorded in its Jobs CRM, for one customer, with a status and an
amount.
_Avoid_: Deal, sale, opportunity, close

**Match**:
The proven link between a Job and the Lead it came from, with the reason it holds. A Job is
matched or it isn't; there are no degrees.
_Avoid_: Attribution, conversion
