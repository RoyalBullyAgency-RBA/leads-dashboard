// Changes to Clients and their config made in the app (#29, #108, #109, #187). Each one reloads what it
// changed after it lands, so the list, the switcher and the Client's view show it at once (#27,
// "Refresh"), and the History, where the database logs every config change. A refused one reloads
// them too, since the usual reason is a Client changed elsewhere meanwhile.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/hooks/use-routing";
import { addClient, renameClient, setBusinessDetail, setClientActive } from "@/lib/clients";
import { addOwnContact, changeOwnContact, removeOwnContact } from "@/lib/contacts";
import { confirmFact, removeFact, saveFactNone, saveFactValue } from "@/lib/facts";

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
export const useSetBusinessDetail = () => useConfigWrite(setBusinessDetail, queryKeys.clients);
export const useSetClientActive = () => useConfigWrite(setClientActive, queryKeys.clients);
export const useAddOwnContact = () => useConfigWrite(addOwnContact, queryKeys.clientContacts);
export const useChangeOwnContact = () => useConfigWrite(changeOwnContact, queryKeys.clientContacts);
export const useRemoveOwnContact = () => useConfigWrite(removeOwnContact, queryKeys.clientContacts);
export const useSaveFactValue = () => useConfigWrite(saveFactValue, queryKeys.clientFacts);
export const useSaveFactNone = () => useConfigWrite(saveFactNone, queryKeys.clientFacts);
export const useConfirmFact = () => useConfigWrite(confirmFact, queryKeys.clientFacts);
export const useRemoveFact = () => useConfigWrite(removeFact, queryKeys.clientFacts);
