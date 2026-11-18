// Changes to Clients and their config, and to the recipients, made in the app (#29, #108, #109,
// #111, #112, #113, #115, #116, #118). Each one reloads what it changed after it lands, so the
// list, the switcher and the Client's view show it at once (#27, "Refresh"), and the History,
// where the database logs every config change. A refused one reloads them too, since the usual
// reason is a Client changed elsewhere meanwhile.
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
import { addWhereShown, removeWhereShown } from "@/lib/where-shown";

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
// A Client's first Own email that is an address, added or corrected, also adds the Client as its
// own recipient (#116).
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
// Adding a place can first record a number the numbers table lacks (*_where_shown.sql), which
// gives it a ring-to (#113), so those reload too.
export const useAddWhereShown = () =>
  useConfigWrite(
    addWhereShown,
    queryKeys.whereShown,
    queryKeys.callslingNumbers,
    queryKeys.ringTos,
  );
export const useRemoveWhereShown = () => useConfigWrite(removeWhereShown, queryKeys.whereShown);
