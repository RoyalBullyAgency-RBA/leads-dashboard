-- A recipient can separate the delivery verb from evidence of past delivery.
create or replace function activity.intent(body text) returns text immutable language sql as $$
 with normalized as (
   select lower(regexp_replace(body, '[[:space:]]+', ' ', 'g')) as message
 )
 select case
 when message ~ '\m(we offer|we sell|grow your business|automated message|press [1-9] to|reply stop to unsubscribe)\M' then 'Spam'
 when message ~ '\m(existing customer|my invoice|our invoice|already scheduled|wrong number|my existing appointment|your supplier)\M' then 'Other'
 when message ~ '\m(confirm|confirming|reschedule|cancel|move|change) (my|our|the|an existing) (appointment|booking|visit)\M' then 'Other'
 when message ~ '\m(resend|re-send|copy of|status of|follow up on|following up on)\M[^.!?]{0,35}\m(quote|estimate|invoice|receipt)\M'
   or message ~ '\m(my|our|your|the|that|previous|original|existing|last) (quote|estimate|invoice|receipt)\M'
   or message ~ '\m(quote|estimate|invoice|receipt)\M[^.!?]{0,45}\m((you|we|i|they|was|were|already|previously) (sent|emailed|provided|gave|received|submitted|issued)|(sent|emailed|provided|submitted|issued)( to [[:alpha:]]+( [[:alpha:]]+){0,3})? (yesterday|last|earlier|previously))\M' then 'Other'
 when message ~ '\m(no|not|don''t|do not|cancel)\M' then null
 when message ~ '\m(need|want|request|looking for|can you|could you|please|schedule|book|get|how much|what do you charge)\M[^.!?]{0,75}\m(repair|replace|install|installation|replacement|inspection|service|tune-up|appointment|fix|visit)\M'
   or message ~ '\m(need|want|request|looking for|can you|could you|please|get)\M[^.!?]{0,45}\m(a|an|new|another|free) (quote|estimate)\M'
   or message ~ '\m(can you|could you|please) (quote|estimate)\M' then 'Inquiry' end
 from normalized
$$;
