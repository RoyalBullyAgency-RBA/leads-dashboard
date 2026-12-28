-- Each independent request must survive surrounding administrative context.
-- Exercise both orders so that neither first-match nor last-match wins.
begin;
select plan(4);
select is_empty($cases$
with history(msg) as (values ('Please resend my invoice'), ('I need a copy of my quote'), ('Please confirm my appointment'), ('I am an existing customer')),
requests(msg) as (values ('can you repair my AC'), ('I need a new estimate'), ('please book an appointment'), ('could you install a heater')),
links(word) as (values (' and '), (' but '), ('. '), ('; '), (' - '), (' also '), (' + '), (' / '), (' then '), (' and also ')),
cases(msg, expected) as (
 select h.msg || l.word || r.msg, 'Inquiry' from history h cross join requests r cross join links l
 union all
 select r.msg || l.word || h.msg, 'Inquiry' from history h cross join requests r cross join links l
 union all
 select msg, 'Other' from history
 union all
 select msg, 'Inquiry' from requests
 union all values
 ('Can you send me a copy of the quote you already gave me for completed work?', 'Other'),
 ('Can you give me a quote to repair damage from recently completed work by another contractor?', 'Inquiry'),
 ('Can you email me the quote that you already sent last week?', 'Other'),
 ('Can I get a quote for a new roof sent to my email?', 'Inquiry'),
 ('I need help with an estimate sent to me three days ago.', 'Other'),
 ('Can I get a new quote for a roof replacement sent to me earlier than Friday?', 'Inquiry'),
 ('I do not need a repair', null),
 ('Please confirm my appointment for service', 'Other'),
 ('Please send me the quote for a repair', 'Other'),
 ('We offer roof repair', 'Spam'),
 ('Could you call me?', null)
)
select msg,expected,activity.intent(msg) as actual from cases where activity.intent(msg) is distinct from expected
$cases$, 'Independent requests stay visible, historical follow-ups remain Other and unsupported intent stays unclear');
-- Adding a scheduling phrase must not turn an independent service request
-- into a description of an existing appointment or document.
select is_empty($cases$
with admin(msg) as (values ('Please resend my invoice'), ('Could you confirm my appointment'), ('Can you resend my receipt')),
jobs(msg) as (values ('install two new heaters'), ('repair the pump'), ('service both furnaces'), ('replace 3 filters')),
timing(msg) as (values (''), (' during your next visit'), (' before the appointment'), (' at our next booking'), (' after your service visit'), (' on the next visit'), (' when you come for the appointment')),
cases(msg, expected) as (
  select a.msg || ' and ' || j.msg || t.msg || '.', 'Inquiry'
    from admin a cross join jobs j cross join timing t
  union all values
    ('Please confirm my inspection and repair follow-up visit.', 'Other'),
    ('Please resend my parts and service tax invoice.', 'Other'),
    ('Please confirm my installation and service site appointment.', 'Other'),
    ('Please resend my invoice and do not install two heaters during your next visit.', 'Other')
)
select msg, expected, activity.intent(msg) from cases where activity.intent(msg) is distinct from expected
$cases$, 'Scheduling context preserves the requested work without inventing new actions');
-- The same service word can modify an administrative noun or introduce
-- a second action. Vary both sides of the conjunction independently.
select is_empty($cases$
with context(prefix, head, detail) as (values
  ('Please confirm my inspection', 'appointment', 'time'),
  ('Could you reschedule our inspection', 'visit', 'date'),
  ('Please resend my parts', 'invoice', 'charges'),
  ('Can you resend our parts', 'receipt', 'details')
), verbs(verb) as (values ('service'), ('repair')),
links(word) as (values (' and '), (' & '), (' plus ')),
cases(msg, expected) as (
  select prefix || word || verb || ' ' || detail || ' for the ' || head, 'Other'
  from context cross join verbs cross join links
  union all
  select prefix || ' ' || head || word || verb || ' ' || object || ' before the visit', 'Inquiry'
  from context cross join verbs cross join links
  cross join (values ('the heater'), ('both pumps'), ('three new units'), ('4 filters')) jobs(object)
  union all values
    ('Please confirm my appointment and service date.', 'Other'),
    ('Please confirm my inspection and repair time.', 'Other'),
    ('Please confirm my inspection and repair the heater.', 'Inquiry'),
    ('Please confirm my inspection and repair time for the scheduled appointment.', 'Other')
)
select msg, expected, activity.intent(msg) from cases where activity.intent(msg) is distinct from expected
$cases$, 'A shared request needs evidence of an independent action');
-- A completed first object tells us nothing about the second. Vary the
-- length of noun modifiers independently of both timing and coordination.
select is_empty($cases$
with context(prefix) as (values
  ('Please resend my invoice'), ('Can you confirm my inspection appointment'),
  ('Please resend our receipt'), ('Could you reschedule the site visit')
), links(word) as (values (' and '), (' & '), (' plus ')),
verbs(verb) as (values ('repair '), ('service ')),
objects(phrase, expected) as (values
  ('cost estimate', 'Other'), ('follow-up visit', 'Other'),
  ('labor and parts invoice', 'Other'), ('site inspection appointment', 'Other'),
  ('annual maintenance cost estimate', 'Other'), ('work order receipt', 'Other'),
  ('cost estimate for the heater', 'Other'), ('schedule details', 'Other'),
  ('the heater', 'Inquiry'), ('both pumps during your next visit', 'Inquiry'),
  ('three boilers before the appointment', 'Inquiry'), ('our AC after the site visit', 'Inquiry'),
  ('the time switch on my boiler', 'Inquiry'), ('a time clock for the pool pump', 'Inquiry'),
  ('our receipt printer', 'Inquiry'), ('the date stamp machine', 'Inquiry'),
  ('time-delay relays on both pumps', 'Inquiry'), ('time-delay fuses', 'Inquiry'),
  ('time delay relays', 'Inquiry'), ('time delay fuses', 'Inquiry'),
  ('time-controlled valves', 'Inquiry'), ('real-time monitors', 'Inquiry'),
  ('receipt-printing equipment', 'Inquiry'), ('date-stamping tools', 'Inquiry'),
  ('time-delay relay installation estimate', 'Other'), ('time delay fuse invoice', 'Other'),
  ('real-time tracking hardware', 'Inquiry'), ('real time tracking hardware', 'Inquiry'),
  ('time switches', 'Inquiry'), ('receipt printers', 'Inquiry'),
  ('cost-estimate', 'Other'), ('estimate:', 'Other'),
  ('estimate', 'Other'), ('visit', 'Other'),
  ('time', 'Other'), ('time clock installation estimate', 'Other'),
  ('water heaters', 'Inquiry'), ('damaged pipes during the appointment', 'Inquiry')
), variants(phrase, expected) as (
  select * from objects
  union all
  select modifier || separator || head, 'Other'
  from (values ('start'), ('end'), ('arrival'), ('pick-up')) m(modifier)
  cross join (values (' '), ('-'), ('‐'), ('‑')) s(separator)
  cross join (values ('time'), ('date')) h(head)
), timing(suffix) as (values
  (''), (' today'), (' tomorrow'), (' next Friday'), (' this afternoon'),
  (' as soon as possible'), (' please'), (' urgently'), (' by noon'),
  (' together'), (' separately'), (' December 30'), (' 30 December 2026'),
  (' 12/30'), (' 2026-12-30'), (' first thing tomorrow'), (' if possible')
), cases(msg, expected) as (
  select prefix || word || verb || phrase || suffix, expected
  from context cross join links cross join verbs cross join variants cross join timing
  union all
  select prefix || ' and repair estimate' || suffix || ' and service receipt tomorrow', 'Other'
  from context cross join timing
  union all
  select prefix || ' and repair estimate' || suffix || ' and service the heater tomorrow', 'Inquiry'
  from context cross join timing
)
select msg, expected, activity.intent(msg) from cases where activity.intent(msg) is distinct from expected
$cases$, 'Classify the object of the coordinated phrase, independent of the first object');
select * from finish();
rollback;
