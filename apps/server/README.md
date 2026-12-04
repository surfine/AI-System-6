# apps/server/ — AI System 6 server source

This directory is now the canonical server source for the main app. The
root `npm start` command runs `node apps/server/server.ts` after rebuilding the
browser bundle.

Older docs may describe `apps/server/` as a mirror rewrite that runs on a separate
port. That phase is over. Treat `apps/server/server.ts`, `apps/server/server/router.ts`,
`apps/server/server/routes/`, and `apps/server/server/importers/` as the active server
implementation unless `CLAUDE.md` says otherwise.

## Run

```sh
npm start
# default: http://localhost:4173
```

Override the port with `PORT=4280 npm start`. For server-only debugging,
`node apps/server/server.ts` also works, but it does not rebuild `apps/desktop/app.bundle.ts`.

`apps/server/server/router.ts` owns the route table and static file fallthrough.
Unknown routes return structured 404s.

## Layout

```
apps/server/
  server.ts                Entry. Builds the route map and starts http.
  server/
    router.ts              Dispatch table.
    lib/
      http.ts              send, readJsonBody, requestSignal,
                           withTimeoutSignal.
      text.ts              decodeHtml, stripTags, cleanText.
      build-info.ts        Version + build-stamp resolution.
      fetch.ts, proxy.ts,
      local-urls.ts,
      lmstudio-models.ts,
      lms-cli.ts,
      numbers.ts, url.ts   Shared server helpers.
    routes/
      *.ts                 Focused route handlers for HTTP APIs.
    importers/
      *.ts                 /api/import-text file-format handlers.
  tsconfig.json            strict TypeScript, noEmit; Node runs the .ts files
                           directly (type stripping). Type checking runs
                           through `npm --prefix apps/server run typecheck`.
```

## Server contracts

- Preserve the UI, API, and browser persistence contracts documented in
  `CLAUDE.md`.
- No new runtime framework, no transpiler, no bundler: only erasable
  TypeScript syntax, run by Node's type stripping.
- Keep one route file per HTTP endpoint where practical.
- Keep shared server logic in `apps/server/server/lib/` or the focused feature
  module (`chat.ts`, `cloud.ts`, `reader.ts`, etc.), not in route files.
- Type public function signatures; no explicit `any`. `tsc --noEmit` in
  strict mode catches contract drift.

## Non-goals

- Behavior changes. If you spot a behavior delta, it is a bug.
- Reordering or removing the System 6 product details documented in
  `CLAUDE.md`.
- Migrating client code into `apps/server/`. Browser code lives in `apps/desktop/app.ts`
  plus `apps/desktop/app/core/`, `apps/desktop/app/features/`, `apps/desktop/app/data/`, `apps/desktop/app/content/`, and
  `apps/desktop/app/vendor/`.
