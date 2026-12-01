// Local stub for deno.land std http/server `serve`: captures the handler, opens no socket.
export type Handler = (req: Request) => Response | Promise<Response>;
let captured: Handler | null = null;
export function serve(handler: Handler) {
  captured = handler;
}
export function takeHandler(): Handler {
  if (!captured) throw new Error("no handler registered");
  return captured;
}
