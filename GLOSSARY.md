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

**Legal business name**:
The name a Client is registered under, which its EIN and A2P registration carry, such as "John's
Roofing and Gutters".
_Avoid_: Company name, entity name

**Public business name**:
The name a Client's site shows the public, which ads and the voice agent's greeting use too, such
as "John's Roofing".
_Avoid_: Stage name, brand name, DBA, display name

**Platform link**:
Which Twilio subaccount, GHL location or Vapi assistant is a Client's, typed once on its config
page as the platform's ID, or marked None with a reason ("not in GHL"). No two Clients share one.
CallSling's company link is kept on the CallSling page, not as a Platform link.
_Avoid_: Integration, connection, account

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
place can't tell its Sources apart.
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
Client reply to them. The same person reaching two Clients is two Leads. Two Messages are
certainly the same person only when they share a phone number or an email; a shared name or
address only suggests it, for staff to decide.
_Avoid_: Prospect, enquiry, contact

## Whether a Lead was reached

Each is worked out from the Lead's Messages and the Client replies to them, as the app sees them.
A call the Client returns from its own phone can't be seen.

**Client reply**:
A call, text or email the Client sent the person after one of their Messages. It belongs to the
Lead but isn't a Message: Messages only come from the person.
_Avoid_: Outgoing message, response, call back

**Reached**:
A Lead who has had two-way contact with the Client: an answered call, or a Client reply.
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
