// A Client's CallSling page (#174, stories 16 and 17): CallSling's own calls and texts for this
// Client, every one as CallSling sent it, and what feeds it, so the data can be checked apart from
// the story Leads tells. Shown in the Client's sidebar only while a CallSling company is linked.
import { createFileRoute } from "@tanstack/react-router";
import { ClientPage, WhereFrom } from "@/components/client-page";
import { MessageList } from "@/components/message-list";

export const Route = createFileRoute("/_authed/clients/$clientId/callsling")({
  head: () => ({ meta: [{ title: "CallSling · Leads Dashboard" }] }),
  component: ClientCallSlingPage,
});

function ClientCallSlingPage() {
  const { session } = Route.useRouteContext();
  const { clientId } = Route.useParams();
  return (
    <ClientPage
      session={session}
      clientId={clientId}
      page="callsling"
      source={undefined}
      subtitle="Its calls and texts as CallSling sent them"
    >
      {({ messages, linked, routing }) => (
        <div className="space-y-6">
          <WhereFrom messages={messages} linked={linked} routing={routing} />
          <MessageList key={clientId} messages={messages} sourceOf={routing.sourceOf} />
        </div>
      )}
    </ClientPage>
  );
}
