// Changes to Clients and their config made in the app (#29, #108, #111, #112). Each one reloads what it
// changed after it lands, so the list, the switcher and the Client's view show it at once (#27,
// "Refresh"), and the History, where the database logs every config change. A refused one reloads
// them too, since the usual reason is a Client changed elsewhere meanwhile.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/hooks/use-routing";
import { addClient, renameClient } from "@/lib/clients";
import {
  addDomain,
  addOwnContact,
  changeDomain,
  changeOwnContact,
  removeDomain,
  removeOwnContact,
} from "@/lib/contacts";
import { addWhereShown, removeWhereShown } from "@/lib/where-shown";

function useConfigWrite<T, R>(write: (input: T) => Promise<R>, changed: readonly string[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSettled: () =>
      Promise.all(
        [changed, queryKeys.configChanges].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

export const useAddClient = () => useConfigWrite(addClient, queryKeys.clients);
export const useRenameClient = () => useConfigWrite(renameClient, queryKeys.clients);
export const useAddOwnContact = () => useConfigWrite(addOwnContact, queryKeys.clientContacts);
export const useChangeOwnContact = () => useConfigWrite(changeOwnContact, queryKeys.clientContacts);
export const useRemoveOwnContact = () => useConfigWrite(removeOwnContact, queryKeys.clientContacts);
export const useAddDomain = () => useConfigWrite(addDomain, queryKeys.clientDomains);
export const useChangeDomain = () => useConfigWrite(changeDomain, queryKeys.clientDomains);
export const useRemoveDomain = () => useConfigWrite(removeDomain, queryKeys.clientDomains);
export const useAddWhereShown = () => useConfigWrite(addWhereShown, queryKeys.whereShown);
export const useRemoveWhereShown = () => useConfigWrite(removeWhereShown, queryKeys.whereShown);
