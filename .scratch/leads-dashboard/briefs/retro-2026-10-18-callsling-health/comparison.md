# Retro comparison: Claude's view vs Sol's reply

Both found the main failure: a problem report was turned into edits, a repeat of the earlier
retro's finding 1 (local only this time). Sol saw something Claude missed: Claude kept editing
and formatting after Stefan's mid-turn "is this read-only?" instead of stopping to answer. Both
agree the existing rules already cover it, so no rule change is proposed.

Sol found three code defects Claude missed, all verified against the code and fixed (implementation):
- "Refused deliveries" showed green "None refused" before the status had loaded.
- The API test row kept an old green result when a later status read failed.
- Sections waited for all three requests (`Promise.allSettled`), so a slow one held the others,
  despite Claude telling Stefan "each part loads on its own". Now each updates when its own answer arrives.
- Wording: "CallSling is delivering" became "Last delivery received …"; one past delivery doesn't
  show current delivery. What earns a green Webhook row is a behaviour question for Stefan.

Sol also flagged: "pushing deploys it to Lovable" was stated as fact, but whether a push applies
the staged migrations in order is unverified. Claude agrees.

Not done: a regression test with one request left pending (route tests don't render pages in jsdom).
