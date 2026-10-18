// Changes to Clients made in the app (#29). Each one reloads the Clients after it lands, so the
// list, the switcher and the Client's view show it at once (#27, "Refresh"). A refused one
// reloads them too, since the usual reason is a Client changed elsewhere meanwhile.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/hooks/use-routing";
import { addClient, renameClient, setFacadeEmail } from "@/lib/clients";

function useClientWrite<T, R>(write: (input: T) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.clients }),
  });
}

export const useAddClient = () => useClientWrite(addClient);
export const useRenameClient = () => useClientWrite(renameClient);
export const useSetFacadeEmail = () => useClientWrite(setFacadeEmail);
