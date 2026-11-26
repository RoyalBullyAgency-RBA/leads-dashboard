// Files a tool writes. Every strict check skips them; a file beside them is handwritten and checked.
export const generatedFiles = [
  "generated/deno-2.1.4.d.ts",
  // Lovable writes these five.
  "src/integrations/supabase/auth-middleware.ts",
  "src/integrations/supabase/client.server.ts",
  "src/integrations/supabase/client.ts",
  "src/integrations/supabase/previewAuthStorage.ts",
  "src/integrations/supabase/types.ts",
  // TanStack Router writes it.
  "src/routeTree.gen.ts",
];
