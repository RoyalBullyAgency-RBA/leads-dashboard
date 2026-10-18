// An open question about a Client, kept visible until Stefan settles it (Art Electric & HVAC,
// #27).
export function ClientFlag({ flag }: { flag: string }) {
  return (
    <p className="mt-1 w-fit rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-900 ring-1 ring-amber-100">
      Needs your answer: {flag}
    </p>
  );
}
