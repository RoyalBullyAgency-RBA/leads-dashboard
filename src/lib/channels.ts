export const CHANNELS = ["call", "text", "email", "form", "chat"] as const;
export type Channel = (typeof CHANNELS)[number];

export const CAPTURED_CHANNELS = ["call", "text"] as const satisfies readonly Channel[];
export type CapturedChannel = (typeof CAPTURED_CHANNELS)[number];
