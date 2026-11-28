// The desk page always has AISystem6ApiOrigin (app/core/api-origin.js, a core
// module). A contract that evaluates one module in its own vm context gives it
// the desktop port: its fetch is that context's own fetch, looked up at call
// time, exactly as the real port's fetch is window.fetch on the desktop.
export function installHttpApiOrigin(context) {
  const port = Object.freeze({ kind: "http", fetch: (input, init) => context.fetch(input, init) });
  const page = context.window && typeof context.window === "object" ? context.window : context;
  page.AISystem6ApiOrigin = port;
  context.AISystem6ApiOrigin = port;
  return port;
}
