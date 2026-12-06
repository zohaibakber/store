export const SHELL_PORT_REQUEST_CHANNEL = "shell:port-request";
export const SHELL_PORT_CHANNEL = "shell:port";

export type ShellPortBridge = { readonly connect: () => void };
