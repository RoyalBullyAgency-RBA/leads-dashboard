// The route key includes the client and the validated period/filters.
export const workspaceFreshness = 30_000;
export const workspaceCache = {
  staleTime: workspaceFreshness,
  preloadStaleTime: workspaceFreshness,
};
