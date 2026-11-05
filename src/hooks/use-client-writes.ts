// Changes to Clients and their config, and to the recipients, made in the app (#29, #108, #115,
// #116). Each one reloads what it changed after it lands, so the list, the switcher and the
// Client's view show it at once (#27, "Refresh"), and the History, where the database logs every
// config change. A refused one reloads them too, since the usual reason is a Client changed
// elsewhere meanwhile.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/hooks/use-routing";
import { addClient, renameClient } from "@/lib/clients";
import { addOwnContact, changeOwnContact, removeOwnContact } from "@/lib/contacts";
import {
  addRecipient,
  changeRecipient,
  removeRecipient,
  switchGlobalRecipientForClient,
  switchRecipient,
} from "@/lib/recipients";

function useConfigWrite<T, R>(write: (input: T) => Promise<R>, ...changed: (readonly string[])[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSettled: () =>
      Promise.all(
        [...changed, queryKeys.configChanges].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

export const useAddClient = () => useConfigWrite(addClient, queryKeys.clients);
export const useRenameClient = () => useConfigWrite(renameClient, queryKeys.clients);
// A Client's first Own email also adds the Client as its own recipient (#116).
export const useAddOwnContact = () =>
  useConfigWrite(addOwnContact, queryKeys.clientContacts, queryKeys.recipients);
export const useChangeOwnContact = () => useConfigWrite(changeOwnContact, queryKeys.clientContacts);
export const useRemoveOwnContact = () => useConfigWrite(removeOwnContact, queryKeys.clientContacts);
export const useAddRecipient = () => useConfigWrite(addRecipient, queryKeys.recipients);
export const useChangeRecipient = () => useConfigWrite(changeRecipient, queryKeys.recipients);
export const useSwitchRecipient = () => useConfigWrite(switchRecipient, queryKeys.recipients);
export const useRemoveRecipient = () => useConfigWrite(removeRecipient, queryKeys.recipients);
export const useSwitchGlobalRecipientForClient = () =>
  useConfigWrite(switchGlobalRecipientForClient, queryKeys.globalRecipientsOff);
