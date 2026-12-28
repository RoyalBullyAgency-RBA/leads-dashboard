create or replace function activity.intent(body text) returns text immutable language sql as $$
 select case
 when body ~* '\m(we offer|we sell|grow your business|automated message|press [1-9] to|reply stop to unsubscribe)\M' then 'Spam'
 when body ~* '\m(existing customer|my invoice|our invoice|already scheduled|wrong number|my existing appointment|your supplier)\M' then 'Other'
 when body ~* '\m(confirm|confirming|reschedule|cancel) (my|our|the|an existing) (appointment|booking|visit)\M' then 'Other'
 when body ~* '\m(copy of (my|our|the|an existing)|resend (my|our|the)) (quote|estimate|invoice|receipt)\M'
   or body ~* '\m(quote|estimate|invoice|receipt) (you |we |they |was |were )?already (sent|gave|provided)\M'
   or body ~* '\m(quote|estimate|invoice|receipt) for (the |our |my )?(completed work|work already done)\M' then 'Other'
 when body ~* '\m(need|want|request|looking for|can you|could you|please|schedule|book|get|how much|what do you charge)\M.{0,75}\m(repair|replace|install|installation|replacement|quote|estimate|inspection|service|tune-up|appointment|fix|visit)\M'
 and body !~* '\m(no|not|don''t|do not|cancel)\M' then 'Inquiry' end
$$;
