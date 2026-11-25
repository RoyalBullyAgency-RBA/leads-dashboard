// No imports: scripts/build-oak-point-jobs.mjs runs this under Node.
export function phoneMatchDigits(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
}
