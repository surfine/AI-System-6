# Services and context

## Why services

The writer configures models in the desk's Control Panel: a cloud provider
with a key, or a local model server. An app must never see any of it. So an
app asks the desk for a **named service**, and the desk runs the call with
its own settings and answers with plain data.

## Calling a service

The window lists the names it may call:

```json
"capabilities": ["services"],
"services": ["desk.modelLabel"]
```

| Method | Params → result |
|---|---|
| `service.request` | `{ name, params, requestId? }` → the service's plain result |
| `service.cancel` | `{ requestId }` → `{ cancelled }` |

- A name not on the window's list, or a window without `services`, answers
  `not-permitted`; a name the desk has no adapter for answers `unavailable`.
- Failures come back as `{ ok: false, reason }` with a short reason. No reply
  and no reason ever carries a key, credential id, base URL or endpoint.
- Give a call a short `requestId` if you may need to stop it; `service.cancel`
  aborts every request and model task the desk started for it, and the reply
  becomes `{ ok: false, reason: "cancelled" }`. Closing the window cancels
  what it left running.
- A request waits 15 s by default. A service that runs a model can take a
  minute or more (six captions from a small local model took about 26 s), so
  pass a longer wait as the call's third argument:
  `client.call("service.request", { name, params }, { timeout: 240000 })`.
  Bureaucracy Meme and Endfield Terminal wait 240 s for their model services.
- On the app's own page every service answers `unavailable`.

## Services the desk offers today

| Name | Params → result |
|---|---|
| `desk.modelLabel` | `{}` → `{ model }`: the display name of the desk's current model, `""` if none. For "Calling <model>…" before a request |
| `bureaucracyMeme.captions` | Bureaucracy Meme's caption drafting |
| `cmf.capabilities`, `cmf.exportUsdz` | CMF Studio's export service |
| `endfield.search`, `endfield.ask`, `endfield.answer` | Endfield Terminal's archive search and answers |

App-specific services are added to the desk with the app that needs them.
When an app's behaviour depends on a setting it cannot see (cloud or local,
which model is ready), the service carries the whole decision and the app
makes one call.

## Model calls

`model.request` and `model.cancel` are reserved in protocol 1 for a general
model call and answer `unavailable` today. Use a named service.

## Publishing context to other windows

An app can hand the desk a small value that the desk's own windows read, for
example what the writer just looked up, so the desk's assistant can ground
an answer in it.

| Method | Params → result |
|---|---|
| `context.publish` | `{ kind, value }` → `{ ok: true }` |

The value is plain data up to 256 KB; the desk keeps the latest per window
and drops it when the window closes. Kinds are a closed list (today
`endfield`: `{ query, answer, results }`); another kind is `invalid`.
