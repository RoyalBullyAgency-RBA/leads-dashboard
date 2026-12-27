create or replace function activity.intent(body text) returns text immutable language sql as $$
 with clauses as (
   select trim(part) as msg
   from unnest(regexp_split_to_array(
     lower(regexp_replace(body, '[[:space:]]+', ' ', 'g')),
     '[.!?;]+|, +| +((and|but|then|plus|also|[-+&/]) +)+(?=(i |we |please |give |send |can |could |need |want |book |schedule ))'
   )) part
 ), fragments as (
   -- Split candidate actions first. An administrative request keeps its
   -- modifiers until its object is complete. Do not infer that a service
   -- noun is a verb from the presence of a later preposition.
   select clause, ord, action, opener,
     lag(action) over (partition by clause order by ord) as previous,
     bool_or(action ~ '\m(confirm|reschedule|cancel|move|change|resend|re-send)\M')
       over (partition by clause order by ord rows between unbounded preceding and 1 preceding) as administrative
   from (select row_number() over () as clause, msg from clauses) c
   cross join lateral (
     select substring(msg from '\m(please|can you|could you)\M') as opener
   ) request
   cross join lateral unnest(regexp_split_to_array(
     msg,
     case when opener is not null and msg !~ '\m(no|not|don''t|do not)\M'
       then ' +((and|but|then|plus|also|[-+&/]) +)+(?=((resend|re-send|confirm|reschedule|cancel|move|change|replace|install|repair|fix|service) +[[:alnum:]]|(quote|estimate) +(my|our|the|a|an|another|new|me|your|that|this|it|us)\M))'
       else '(?!)'
     end
   )) with ordinality as parts(action, ord)
 ), objects as (
   -- In "repair cost estimate for the heater" the head is estimate.
   -- In "repair the heater during the visit" the head is heater.
   select *, regexp_replace(action,
     ' (during|before|after|at|on|when|while|until|by|for|following|between|prior to|ahead of|once|with|as|in|outside|within|from|to|of|about|regarding) .*$', '') as object_phrase
   from fragments
 ), object_types as (
   -- A determiner or quantity after the service verb introduces its own
   -- object ("repair our receipt printer"). Otherwise recognize a shared
   -- administrative noun without making assumptions about what follows it.
   -- Skip compound equipment modifiers, but keep looking for a later
   -- document head ("time clock installation estimate").
   select *, action ~ '^[a-z]+ (a|an|my|our|the|your|this|that|these|those|it|both|all|one|two|three|four|five|six|seven|eight|nine|ten|[0-9]+)\M' as explicit_object,
     -- A hyphenated modifier cannot be the head of its
     -- compound. Allow final heads such as cost-estimate and start-time.
     -- "Real time" modifies equipment in either spelling. A later
     -- document noun still qualifies, as in "real-time tracking estimate".
     -- For spaced compounds the last recognized noun wins:
     -- "time delay relay" is equipment, "time delay relay invoice" is not.
     object_phrase ~ ('\m((?<!\mreal[ ‐‑-])times?|dates?|details?|charges?|appointments?|bookings?|visits?|invoices?|receipts?|quotes?|estimates?)\M(?![-‐‑][[:alnum:]])'
       || '(?!.* (switch(es)?|clocks?|stamps?|printers?|readers?|scanners?|machines?|terminals?|displays?|controllers?|recorders?|meters?|relays?|sensors?|systems?|devices?|units?|fuses?|valves?|monitors?|equipment|tools?)\M)') as admin_noun
   from objects
 ), classified as (
   select *, admin_noun and not explicit_object as admin_object
   from object_types
 ), boundaries as (
   select *, sum(case
     when ord = 1 then 1
     when action ~ '^(repair|service|install|replace|fix) ' and
       administrative and (
         admin_object
         or (previous ~ '\m(confirm|reschedule|cancel|move|change|resend|re-send)\M'
           and previous !~ '\m(appointment|booking|visit|invoice|receipt|quote|estimate)\M'
           and not explicit_object)
       ) then 0
     else 1 end) over (partition by clause order by ord) as group_id
   from classified
 ), actions as (
   -- Reuse the object decision below. A possessive in "repair our
   -- receipt printer" does not turn the equipment into a prior document.
   select (array_agg(not admin_object and action ~ '^(repair|service|install|replace|fix) ' order by ord))[1] as independent_service,
     case when group_id = 1 then '' else opener || ' ' end ||
     string_agg(action, ' and ' order by ord) as msg
   from boundaries group by clause, group_id, opener
 ), evidence as (
   select
     msg ~ '\m(we offer|we sell|grow your business|automated message|press [1-9] to|reply stop to unsubscribe)\M' as spam,
     msg ~ '\m(existing customer|my invoice|our invoice|already scheduled|wrong number|my existing appointment|your supplier)\M'
       as customer_context,
     msg ~ '\m(confirm|confirming|reschedule|cancel|move|change) (my|our|the|an existing) ([[:alnum:]-]+ )*(appointment|booking|visit|time|date)\M' as existing,
     msg ~ '\m(resend|re-send|copy of|status of|follow up on|following up on)\M.{0,35}\m(quote|estimate|invoice|receipt)\M'
       or (not independent_service and msg ~ '\m(my|our|your|the|that|previous|original|existing|last) (quote|estimate|invoice|receipt)\M')
       or msg ~ '\m(quote|estimate|invoice|receipt)\M.{0,45}\m((you|we|i|they|was|were|already|previously) (sent|emailed|provided|gave|received|submitted|issued)|(sent|emailed|provided|submitted|issued)\M.{0,45}\m(yesterday|last (week|month|year|night|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|earlier (today|this week|this month)|earlier$|previously|ago))\M' as prior_doc,
     msg ~ '\m(no|not|don''t|do not|cancel)\M' as negated,
     msg ~ '\m(need|want|request|looking for|can you|could you|please|get|give me|send me)\M.{0,45}\m(a|an|new|another|free) (quote|estimate)\M'
       or msg ~ '\m(can you|could you|please) (quote|estimate)\M' as quote_request,
     msg ~ '\m(need|want|request|looking for|can you|could you|please|schedule|book|get|how much|what do you charge)\M.{0,75}\m(repair|replace|install|installation|replacement|inspection|service|tune-up|fix)\M'
       or msg ~ '\m(need|want|request|schedule|book|get)\M.{0,35}\m(a|an|new|another) (appointment|visit)\M' as service_request
   from actions
 )
 select case
   when bool_or(spam) then 'Spam'
   when bool_or(not negated and not prior_doc and not existing and (quote_request or service_request)) then 'Inquiry'
   when bool_or(prior_doc or existing or customer_context) then 'Other'
 end from evidence
$$;
