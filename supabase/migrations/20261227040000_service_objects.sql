create or replace function activity.intent(body text) returns text immutable language sql as $$
 with clauses as (
   select trim(part) as msg
   from regexp_split_to_table(
     lower(regexp_replace(body, '[[:space:]]+', ' ', 'g')),
     '[.!?;]+|, +| +((and|but|then|plus|also|[-+&/]) +)+(?=(i |we |please |give |send |can |could |need |want |book |schedule ))'
   ) part
 ), actions as (
   -- Share the opener only across verbs with their own object. Keep noun
   -- lists and negated requests from creating affirmative actions.
   -- Keep a coordinated modifier with its booking or document head, even
   -- across intervening nouns. Limit the head search to the direct object.
   -- A conjunction or a scheduling phrase starts a separate constituent
   -- so a later visit cannot turn a requested job into an existing booking.
   select case when ord = 1 then action else opener || ' ' || action end as msg
   from clauses
   cross join lateral (
     select substring(msg from '\m(please|can you|could you)\M') as opener
   ) request
   cross join lateral regexp_split_to_table(
     msg,
     case when opener is not null and msg !~ '\m(no|not|don''t|do not)\M'
       then ' +((and|but|then|plus|also|[-+&/]) +)+(?=((resend|re-send|confirm|reschedule|cancel|move|change) +[[:alnum:]]|(replace|install|repair|fix|service) +(?!((?!(and|but|then|plus|also|during|before|after|at|on|when|while|until|by|for|following|between|prior|ahead|once|with|as|in|outside|within) )[[:alnum:]-]+ )*(appointment|booking|visit|invoice|receipt|quote|estimate)\M)[[:alnum:]]|(quote|estimate) +(my|our|the|a|an|another|new|me|your|that|this|it|us)\M))'
       else '(?!)'
     end
   ) with ordinality as parts(action, ord)
 ), evidence as (
   select
     msg ~ '\m(we offer|we sell|grow your business|automated message|press [1-9] to|reply stop to unsubscribe)\M' as spam,
     msg ~ '\m(existing customer|my invoice|our invoice|already scheduled|wrong number|my existing appointment|your supplier)\M'
       as customer_context,
     msg ~ '\m(confirm|confirming|reschedule|cancel|move|change) (my|our|the|an existing) ([[:alnum:]-]+ ){0,6}(appointment|booking|visit)\M' as existing,
     msg ~ '\m(resend|re-send|copy of|status of|follow up on|following up on)\M.{0,35}\m(quote|estimate|invoice|receipt)\M'
       or msg ~ '\m(my|our|your|the|that|previous|original|existing|last) (quote|estimate|invoice|receipt)\M'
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
