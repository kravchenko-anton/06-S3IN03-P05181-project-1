# 06-S3IN03-P05181-project-1

SPA demo of **race conditions** in async search (TypeScript + Node.js).

Shows what happens when older API responses overwrite newer results, and how to fix it with request IDs + `AbortController`.

## Stack

- Node.js HTTP server (`src/server.ts`)
- Browser SPA (`src/client/app.ts` → compiled to `public/app.js`)
- Static UI (`public/index.html`)

## Setup

```bash
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000).

| Script | What it does |
|--------|----------------|
| `npm run build:server` | Compile server → `dist/server.js` |
| `npm run build:client` | Compile client → `public/app.js` |
| `npm run build` | Build both |
| `npm start` | Build + run server on port 3000 |

## Modes

| Mode | Behavior |
|------|----------|
| **naive** | Every response is applied. Slow old request can overwrite a newer search. |
| **fixed** | Previous in-flight request is aborted; stale responses are ignored by request ID. |

## Demo controls

| Button | Scenario |
|--------|----------|
| Race | Slow `python` (800 ms) then fast `javascript` (100 ms) |
| Race x5 | Same race 5 times; counts wrong final views |
| Reverse | Fast then slow — usually fine even in naive |
| Stale err | Slow 500 for `python`, then fast OK for `javascript` |
| Empty / 500 / Broken JSON / Bad structure / Network err | Error handling cases |

## API

`GET /api/courses?q=&delay=&mode=`

| Param | Description |
|-------|-------------|
| `q` | Search query (title / category) |
| `delay` | Artificial latency in ms |
| `mode` | `ok` \| `500` \| `broken_json` \| `bad_structure` |

Example success response:

```json
{
  "query": "python",
  "items": [
    { "id": 1, "title": "Python Basics", "category": "python" }
  ]
}
```

## Project layout

```
├── public/
│   ├── index.html
│   └── app.js          (generated)
├── src/
│   ├── server.ts
│   └── client/app.ts
├── dist/               (generated)
├── package.json
├── tsconfig.server.json
└── tsconfig.client.json
```

## Log format

Each request is one comma-separated line:

```
#id, mode, query (delayms), sentAt, receivedAt, outcome, decision, finalView
```
