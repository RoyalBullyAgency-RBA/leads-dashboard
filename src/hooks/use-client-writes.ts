// A refused write reloads too: the usual reason is that the row changed elsewhere.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/hooks/use-routing";
import { addClient, renameClient, setBusinessDetail, setClientActive } from "@/lib/clients";
import {
  addDomain,
  addOwnContact,
  changeDomain,
  changeOwnContact,
  removeDomain,
  removeOwnContact,
  setRingTo,
} from "@/lib/contacts";
import { changeJobsCrm, removeJobsCrmKey, setJobsCrmKey } from "@/lib/jobs-crm";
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
export const useSetBusinessDetail = () => useConfigWrite(setBusinessDetail, queryKeys.clients);
export const useSetClientActive = () => useConfigWrite(setClientActive, queryKeys.clients);
// The database adds the Client as its own recipient with its first Own email.
export const useAddOwnContact = () =>
  useConfigWrite(addOwnContact, queryKeys.clientContacts, queryKeys.recipients);
export const useChangeOwnContact = () =>
  useConfigWrite(changeOwnContact, queryKeys.clientContacts, queryKeys.recipients);
export const useRemoveOwnContact = () => useConfigWrite(removeOwnContact, queryKeys.clientContacts);
export const useSetRingTo = () => useConfigWrite(setRingTo, queryKeys.ringTos);
export const useAddDomain = () => useConfigWrite(addDomain, queryKeys.clientDomains);
export const useChangeDomain = () => useConfigWrite(changeDomain, queryKeys.clientDomains);
export const useRemoveDomain = () => useConfigWrite(removeDomain, queryKeys.clientDomains);
export const useChangeJobsCrm = () => useConfigWrite(changeJobsCrm, queryKeys.clients);
export const useSetJobsCrmKey = () => useConfigWrite(setJobsCrmKey, queryKeys.jobsCrmKeys);
export const useRemoveJobsCrmKey = () => useConfigWrite(removeJobsCrmKey, queryKeys.jobsCrmKeys);
export const useAddRecipient = () => useConfigWrite(addRecipient, queryKeys.recipients);
export const useChangeRecipient = () => useConfigWrite(changeRecipient, queryKeys.recipients);
export const useSwitchRecipient = () => useConfigWrite(switchRecipient, queryKeys.recipients);
export const useRemoveRecipient = () => useConfigWrite(removeRecipient, queryKeys.recipients);
export const useSwitchGlobalRecipientForClient = () =>
  useConfigWrite(switchGlobalRecipientForClient, queryKeys.globalRecipientsOff);
