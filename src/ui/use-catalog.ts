import { useQuery } from "@tanstack/react-query";
import { companyCatalog } from "@/functions/create-client";
export function useCatalog() {
  return useQuery({
    queryKey: ["companyCatalog"],
    queryFn: () => companyCatalog(),
    staleTime: Infinity,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
