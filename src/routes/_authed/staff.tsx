// Staff (#241), in the agency view: who may use the app. A staff member adds someone by email,
// with a password to hand them or an emailed invite, and removes anyone but themselves; a removed
// account sees nothing from then on, as the database checks the list on every request.
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { FieldProblem } from "@/components/field-problem";
import { LoadError } from "@/components/message-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/hooks/use-routing";
import { addStaff, addedMessage, listStaff, removeStaff, type StaffMember } from "@/lib/staff";

export const Route = createFileRoute("/_authed/staff")({
  head: () => ({ meta: [{ title: "Staff · Leads Dashboard" }] }),
  component: StaffPage,
});

const STAFF_KEY = ["staff"];

function StaffPage() {
  const { session } = Route.useRouteContext();
  const staff = useQuery({ queryKey: STAFF_KEY, queryFn: listStaff });

  let list: ReactNode;
  if (staff.error) list = <LoadError message={errorMessage(staff.error)} />;
  else if (!staff.data) list = <p className="text-sm text-zinc-500">Loading…</p>;
  else list = <StaffList staff={staff.data} me={session.user.id} />;

  return (
    <AppShell
      session={session}
      view={{ kind: "agency", page: "staff" }}
      title="Staff"
      subtitle="Who can sign in and see every Client. Nobody else sees anything."
    >
      <div className="mx-auto max-w-2xl space-y-6">
        <Section label="Add someone" hint="An account with that email is added as it is.">
          <AddStaffForm />
        </Section>
        <Section label="Staff" hint="Removing someone ends their access straight away.">
          {list}
        </Section>
      </div>
    </AppShell>
  );
}

function StaffList({ staff, me }: { staff: StaffMember[]; me: string }) {
  return (
    <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
      {staff.map((member) => (
        <StaffRow key={member.user_id} member={member} isMe={member.user_id === me} />
      ))}
    </ul>
  );
}

function StaffRow({ member, isMe }: { member: StaffMember; isMe: boolean }) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => removeStaff(member.user_id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: STAFF_KEY }),
  });
  const added = new Date(member.added_at).toLocaleDateString(undefined, { dateStyle: "medium" });

  return (
    <li role="group" aria-label={member.email} className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium wrap-break-word">{member.email}</span>
        {isMe ? (
          <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-700">You</span>
        ) : (
          <button
            type="button"
            aria-label={`Remove ${member.email}`}
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
            className="text-xs font-medium text-red-700 underline-offset-2 hover:underline disabled:opacity-40"
          >
            {remove.isPending ? "Removing…" : "Remove"}
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        Added {added}
        {member.added_by ? ` by ${member.added_by}` : ""}
      </p>
      {remove.error && <FieldProblem message={errorMessage(remove.error)} />}
    </li>
  );
}

function AddStaffForm() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => addStaff(email.trim(), password),
    onSuccess: (outcome) => {
      setDone(addedMessage(email.trim(), outcome));
      setEmail("");
      setPassword("");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: STAFF_KEY }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setDone(null);
    add.mutate();
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      <div className="space-y-2">
        <Label htmlFor="staff-email">Email</Label>
        <Input
          id="staff-email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="staff-password">Password (optional)</Label>
        <Input
          id="staff-password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 8 characters"
        />
        <p className="text-xs text-zinc-500">
          Give them this password to sign in with. Leave it empty to email them an invite instead;
          they can always sign in with an emailed link.
        </p>
      </div>
      {add.error && <FieldProblem message={errorMessage(add.error)} />}
      {done && (
        <p role="status" className="text-sm text-emerald-800">
          {done}
        </p>
      )}
      <Button type="submit" disabled={add.isPending}>
        {add.isPending ? "Adding…" : "Add"}
      </Button>
    </form>
  );
}

function Section({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="rounded-xl border border-zinc-200 bg-white p-5">
      <h2 id={heading} className="text-sm font-medium">
        {label}
      </h2>
      <p className="mt-0.5 text-sm text-zinc-500">{hint}</p>
      <div className="mt-3">{children}</div>
    </section>
  );
}
