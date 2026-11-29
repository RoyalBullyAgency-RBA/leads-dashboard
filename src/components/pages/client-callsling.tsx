import { getRouteApi } from "@tanstack/react-router";
import { ClientPage, WhereFrom } from "@/components/client-page";
import { MessageList } from "@/components/message-list";

const route = getRouteApi("/_authed/clients/$clientId/callsling");

export function ClientCallSlingPage() {
  const { session } = route.useRouteContext();
  const { clientId } = route.useParams();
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
