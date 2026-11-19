// The phone reading a Job and a Lead are matched by (#224, Implementation Decisions): strip
// everything but digits, and keep the last ten when there are ten or more, so a country code or
// a 00 dialing prefix before the local number doesn't stop a match. Jobs read their phones with
// it (src/lib/jobs.ts), and matching a Lead to a Job reads both sides with it (#227).
//
// It is not how the Leads module shows a number: formatPhone (src/lib/messages.ts) shows only a
// US number as (972) 555-0100 and anything else as stored, and that stays as it is. Plain code
// with no imports, so the load script runs it under Node too (scripts/build-oak-point-jobs.mjs).
export function phoneMatchDigits(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
}
