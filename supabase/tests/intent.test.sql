-- Each independent request must survive surrounding administrative context.
-- Exercise both orders so that neither first-match nor last-match wins.
begin;
select plan(1);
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
select * from finish();
rollback;
