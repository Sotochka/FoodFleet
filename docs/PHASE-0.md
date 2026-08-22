# Phase 0 — Clean slate & walking skeleton

Your work plan. Every step names what to decide, how to prove it works, and the trap waiting in it. No file contents — writing them is the point.

**Goal.** One trivial feature travels HTTP request → validated input → database row → green CI, on infrastructure you can start from scratch on any machine.

**Deliberately not clean-architected.** Build `identity` as a flat, slightly ugly module. You need something to feel the pain of before Phase 2 fixes it. Resist the urge to start layering.

**No Elysia.** This plan uses `Bun.serve()` directly — its `routes` object gives you method-based routing, params, and streaming natively. TypeBox stays for validation (it was never Elysia-specific); JWT gets hand-rolled with `jose`; OpenAPI is a hand-maintained document rather than something a plugin infers, at least for now. You lose Elysia's auto schema→OpenAPI inference and its plugin-scoping model — the tradeoff for one less dependency and one less framework's mental model to hold. Revisit Elysia later if route composition gets painful; nothing here is one-way.

---

## 1. Clear the ground

Delete `apps/api-gateway/` and `apps/orders-worker/`. Both are empty scaffolds.

**Decide:** repo layout. You're building a single application until Phase 9, so `src/` at the repo root is the honest choice — `apps/` implies workspaces you don't have. Keep `infra/` for Compose and anything else operational.

**Also decide:** whether `dist/` and `.DS_Store` are properly gitignored. Your current `git status` shows committed build output, which means `.gitignore` needs attention before it becomes habit.

---

## 2. Bun project skeleton

`bun init` gets you started, but read what it generates rather than accepting it.

**Decide:**
- `"type": "module"` — yes, ESM throughout
- Script names: `dev`, `typecheck`, `test`, `lint`, `db:generate`, `db:migrate`. Settle the vocabulary now; you'll type these thousands of times.
- Entry point path

**Verify:** `bun run dev` starts something and `bun --hot` reloads on save.

**Trap:** don't install `dotenv`, `nodemon`, `ts-node`, `tsx`, or a web framework (Elysia, Express, Hono...). Bun's runtime plus `Bun.serve()` does all of it natively. Every dependency you add here is a signal you're writing Node out of habit.

---

## 3. TypeScript configuration — write this by hand

This is the config most worth understanding, and the one people most often copy blindly. Install `typescript` plus `@typescript/native-preview` for TS 7's `tsgo`.

**The mental model that matters:** Bun executes TypeScript directly by stripping types. It never typechecks. So `tsc`/`tsgo` is a *linter you run separately*, and `noEmit` is true forever. If you internalize nothing else from this step, internalize that.

**Decide each of these deliberately:**

| Setting | What you're choosing |
|---|---|
| `moduleResolution` | `bundler` matches how Bun actually resolves |
| `module` / `target` | Bun supports current syntax; no reason to downlevel |
| `noEmit` | Always true — see above |
| `strict` | Non-negotiable, but it's only the floor |
| `noUncheckedIndexedAccess` | Not in `strict`. Turn it on — array access returns `T \| undefined`, which is the truth |
| `exactOptionalPropertyTypes` | Not in `strict`. Turn it on — distinguishes "absent" from "explicitly undefined", which matters for a domain model |
| `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature` | Cheap, catch real bugs |
| `verbatimModuleSyntax` | Forces explicit `import type` — makes your dependency graph honest, which Phase 2 will thank you for |
| `types` | Include Bun's types |
| `paths` | Decide your alias scheme now; it shapes Phase 2's boundary rules |

**Verify:** `bunx tsgo --noEmit` runs clean, and deliberately breaking a type makes it fail.

**Trap:** the two flags outside `strict` (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) are annoying for a week and then invisible. Turn them on now — retrofitting them into a large codebase is miserable.

---

## 4. Server bootstrap with `Bun.serve()`

Moved forward from its usual slot (see the original ordering note at the bottom) so you have a running server before infra and config exist. This is the app shell, before any feature lives in it — structural decisions, separate from a feature's actual routes.

**Decide:**
- **`createApp()` factory vs entry point.** A function that returns a configured object wrapping `Bun.serve()`'s config (routes, fetch fallback, error handler) so tests can exercise routes without binding a port — `Bun.serve({ ..., port: 0 })` picks a free port, or you can call handlers directly in unit tests. Decide this now; retrofitting it in step 10 is friction.
- **How route modules compose.** `Bun.serve()`'s `routes` object is just a plain object keyed by path, so composition is plain-object merging: each module exports a `Record<string, RouteHandler>` (or per-method object), the root app spreads them together. No plugin system, no scoping rules to learn — the tradeoff for giving up Elysia's dependency-injection-style context.
- **Global error handling.** `Bun.serve({ error })` catches anything a handler throws. Even a provisional error shape now; Phase 4 formalizes it as RFC 9457. The rule to establish: handlers throw, one function translates to a response.
- **Request logging.** Correlation ID per request (generate a UUID or read an incoming header) in a small wrapper you call at the top of each handler, or centralize it by having every route handler go through one `withLogging(handler)` combinator. Cheap now, and Phase 8 builds tracing directly on it.
- **Health endpoint.** `GET /health` returning `{ status: "ok" }` at minimum. Liveness vs readiness gets separated properly in Phase 8.
- **Graceful shutdown.** Listen for `SIGTERM`, call `server.stop()` (Bun's server exposes this) to stop accepting new connections while in-flight ones drain. Phase 8 revisits it once a Kafka consumer needs draining too.
- **OpenAPI.** No plugin infers this for you without Elysia. Decide: either hand-write `openapi.json`/`.yaml` as you add routes and serve it from a static route, or skip it entirely until Phase 4 and rely on the TypeBox schemas as documentation-by-code for now. Don't reach for a schema-to-OpenAPI generator library just to avoid typing YAML for three routes.

**Verify:** the server starts, `/health` responds, an unhandled `throw` in a handler returns your error shape rather than a stack trace, and `SIGTERM` shuts down cleanly instead of dropping connections.

**Trap:** it's tempting to put shared logic (auth, tenancy, logging) into one global `fetch` wrapper. Resist beyond logging and error handling — Phase 2 wants that behavior scoped per module, and un-picking a global wrapper later is unpleasant. Also resist reaching for a router library "because that's what everyone does" — `Bun.serve()`'s `routes` object already gives you exact-path and `:param` matching.

---

## 5. The spike — go/no-go, half a day

Throwaway code in a scratch folder. Delete it when you're done. The point is a decision, not an artifact.

**Prove, end to end:** `Bun.serve()` route → TypeBox validation (call `Value.Check`/`Value.Decode` yourself on the parsed body) → Drizzle query over `Bun.sql` → Postgres → assertion in `bun:test` → `tsgo` typechecks the whole thing.

**Decision it produces:** does TypeScript 7 handle your codebase? If not, drop to TypeScript 5.x. Because Bun strips types itself, that's a devDependency swap and zero code changes — which is exactly why this risk is now cheap.

**Verify:** all four pieces green. Then delete it.

**Trap:** don't let the spike become the project. It exists to answer one question.

---

## 6. Config loading

The first real 12-Factor lesson: **parse and validate all configuration at boot, fail loudly, never read `process.env` anywhere else.**

**Decide:** a TypeBox schema for your environment, a single module that validates it once and exports a typed object, and what happens on failure (crash immediately with a readable message — never a silent default).

**Verify:** delete a required variable, start the app, get a clear error naming the missing key.

**Trap:** understand Bun's `.env` precedence (`.env`, `.env.local`, `.env.<NODE_ENV>`) before you're debugging why the wrong database got wiped. And commit a `.env.example` — never the real one.

---

## 7. Local infrastructure

Rewrite `infra/docker-compose.yaml` yourself. Swap Kafka for Redpanda while you're there.

**Decide:**
- Postgres image — you need PostGIS by Phase 7, so consider starting on a PostGIS-enabled image now
- Redpanda: single-node dev mode, and whether you want Redpanda Console (a web UI for topics — genuinely useful when Phase 5 starts)
- Named volumes vs bind mounts
- Healthchecks and `depends_on: condition: service_healthy` — you'll want these the first time your app races the database on startup
- Port mappings you can remember

**Verify:** `docker compose up` from clean, then `psql` connects and `rpk topic list` responds.

**Trap:** Redpanda needs explicit dev-mode flags to run single-node without a cluster. Read its Docker docs rather than guessing.

---

## 8. Database schema & migrations

**Decide:**
- `drizzle.config.ts` for `drizzle-kit` — note this is *separate* from your runtime client setup. Two different configs, commonly confused.
- Migration workflow: `generate` (from schema diff) vs `push` (direct). Use `generate` and commit the SQL — Phase 3 teaches expand/contract, which needs real migration files.
- Primary keys: UUIDv7 via `Bun.randomUUIDv7`. Decide whether generation happens in the app or the database, and be consistent.
- Timestamp columns: `timestamptz`, always. Never naive timestamps.

**Verify:** a migration generates, applies to a clean database, and the SQL is committed.

**Trap:** Drizzle's schema definition is not your domain model. Right now they'll look identical. In Phase 2 they diverge, and if you've conflated them, that phase gets much harder.

---

## 9. The `identity` module

Flat and simple: `POST /register`, `POST /login`, `GET /me`. These are routes added into the shell you built in step 4.

**Decide:**
- `Bun.password` for hashing — read up on argon2id parameters rather than accepting defaults blindly
- JWT: hand-roll signing/verification with `jose` or Bun's built-in `crypto`. Recommendation: hand-roll it once so you understand the three segments (header, payload, signature) before ever reaching for a library that hides them.
- Where validation lives — a TypeBox schema per route, checked at the top of the handler before touching the DB
- Error shape — even a provisional one; Phase 4 formalizes it as RFC 9457

**Verify:** register, log in, call `/me` with the token, get your user back. Then call `/me` with a tampered token and get rejected.

**Trap:** without Elysia's chained type inference there's no "breaking the chain loses types" trap — but the equivalent risk is losing type safety across the `routes` object boundary. Keep each handler's request/response types explicit (don't let them get inferred as `any` through a loosely-typed router record) rather than discovering it at runtime.

---

## 10. Tests

**Decide:**
- Test file layout — colocated or a `test/` tree. Colocated ages better with Phase 2's module structure.
- Postgres for tests: Testcontainers, or a second Compose database. **Verify Testcontainers works under Bun before committing to it** — if it doesn't, a Compose-managed test database is a perfectly good fallback.
- Isolation strategy: transaction-per-test with rollback, or truncate between tests. Decide now; retrofitting is painful.

**Write two tests:** one pure unit test, one e2e test hitting real HTTP (call your `createApp()` handlers directly, or `fetch()` against a `port: 0` instance) and real Postgres.

**Verify:** `bun test` green in under 30 seconds from cold.

**Trap:** if the suite is slow at two tests, it will be unusable at two hundred. Fix speed now, while the problem is small.

---

## 11. Quality gates

**Biome** — run `biome init` and then actually read the rule set. Decide your formatting opinions once. Note Biome handles format *and* lint; ESLint enters only in Phase 2, purely for architecture boundary rules.

**lefthook** — pre-commit runs format and lint; pre-push runs typecheck and tests. Decide the split based on what you're willing to wait for.

**Verify:** a badly formatted commit gets fixed or rejected automatically.

---

## 12. Container & CI

**Dockerfile:** multi-stage, ending in `bun build --compile` producing a standalone binary in a distroless or `scratch` base.

**Decide:** whether migrations run as a container entrypoint, an init container, or a separate CI step. (Separate step is the right answer, but understand why before accepting it.)

**GitHub Actions:** install → typecheck → lint → test. Service containers or Testcontainers for Postgres.

**Verify:** the image builds, runs, and is startlingly small. CI is green on a fresh clone.

**Trap:** `bun build --compile` and native dependencies don't always agree. If it fights you, a plain `oven/bun` runtime image is a fine fallback — note it and move on.

---

## Done when

- `git clone && docker compose up && bun test` works on a machine that has never seen this project
- CI green: typecheck, lint, tests
- You can register, log in, and call an authenticated endpoint
- Container image builds and runs
- **You can explain every line of every config file you wrote**

That last one is the real gate.

---

## Order in this revision

1–3 in one sitting (ground, skeleton, tsconfig). **4 next** — the `Bun.serve()` shell, so you have a running `/health` endpoint before anything else exists; this is pulled forward from its original later slot specifically so you can start "actually building" sooner. 5 is the go/no-go spike, run against that same shell. Then 6–8 (config, infra, data). 9 writes the first real feature into the shell from step 4. 10 (tests), then 11–12 (gates and packaging) last, since they're easiest to add once something exists to gate.

## Reference docs

Bun (runtime APIs, `Bun.serve()` routing, `.env`, test runner, `build --compile`) · TypeBox · Drizzle (schema, drizzle-kit, Bun SQL driver) · `jose` (JWT) · Biome · Redpanda Docker quickstart.

Read primary docs over blog posts. This stack moves fast enough that anything more than a few months old may be wrong.
