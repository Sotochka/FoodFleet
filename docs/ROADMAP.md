# FoodFleet — Engineering Roadmap

A food-delivery backend built as a deliberate curriculum. Twelve phases, each one creating the pain that the next phase solves.

**Stack.** Bun · TypeScript 7 · Elysia · Drizzle · Postgres · Redpanda · TypeBox · `bun:test`. Single application, no workspaces — those arrive in Phase 9 when there's a second deployable to justify them. Full stack table and the still-open decisions are at the end.

**Architecture.** Clean Architecture (ports & adapters) inside each module, DDD tactical patterns in the modules that earn them, DDD strategic design to decide where the boundaries go in the first place. Elysia is an adapter at the edge and nothing more — the domain layer never learns it exists.

**Why Elysia is a good fit for this, specifically.** Elysia gives you no DI container, no module system, and no opinions, which means you build the composition root by hand. For a project whose purpose is understanding how this stuff works, that is the feature. You also lose the decorator dependency entirely — no `reflect-metadata`, no `emitDecoratorMetadata` — which removes the riskiest interaction in the stack.

**One judgment call baked in:** you will *not* apply full DDD to all six modules. Classifying subdomains as core / supporting / generic, and giving `notifications` a plain service while `orders` gets a full aggregate, is the actual professional skill. Applying tactical DDD everywhere is the most common way teams make DDD look bad.

**Timeline.** ~37–46 weeks of focused work. Realistically 15–20 months of evenings. Slightly longer than the same roadmap on NestJS, because you hand-build the command bus, the telemetry wiring, and the health checks that Nest would ship — most of that time is learning rather than toil.

---

## Phase 0 — Clean slate & walking skeleton

**~1–2 weeks**

**Goal.** Delete `apps/api-gateway` and `apps/orders-worker` (both empty). Stand up a single application where one trivial feature goes from HTTP request → database row → green CI, plus the test infrastructure every later phase depends on.

**Step 0 — a half-day spike.** Much smaller than it would have been on Nest, since nothing here depends on decorators. Prove: Elysia route → TypeBox validation → Drizzle query over `Bun.sql` → `bun:test` green, with `tsc` from TypeScript 7 typechecking the whole thing. Bun executes TypeScript directly, so TS 7 is *only* a typechecker here — if it chokes, you drop to TS 5.x with zero code changes. That is the entire risk surface now.

**You build.** A single `identity` module: register, login, `GET /me`. One table. Docker Compose with Postgres and Redpanda. One CI pipeline. Deliberately *not* clean-architected yet — you need something to feel the pain of before you fix it in Phase 2.

**Concepts.**
- Single-application project structure; folder conventions that survive Phase 2
- Bun-native platform: `Bun.serve` (under Elysia), `Bun.sql`, `Bun.password`, `Bun.file`, built-in `.env` loading, `bun --hot`
- `bun build --compile` for a standalone binary and a distroless container image
- 12-Factor App; config parsed and validated at boot, never read ad hoc
- Docker Compose for local infrastructure
- CI pipeline skeleton
- Test pyramid — what lives at each level
- Testcontainers
- Advanced TypeScript: generics, conditional and mapped types
- Branded types for IDs
- Runtime validation + static inference (parse, don't validate)
- `Result`/`Either` vs exceptions
- Elysia basics: routing, handlers, the type-level method chain

**Testing focus.** Make the loop fast. One e2e test hitting real HTTP and real Postgres, one unit test, both green in CI in under 30 seconds. `bun:test` should make that trivial. Test-after throughout — you're learning tooling, not design.

**Done when.** `git clone && docker compose up && bun test` works on a clean machine.

---

## Phase 1 — Strategic design: contexts & language

**~1 week (can compress to an afternoon — see "Right-sizing" below)**

**Goal.** Decide where the boundaries go *before* writing the code that will have to live inside them. This is the cheapest week in the entire roadmap and it determines the value of the next eleven phases.

**Why this phase exists, concretely.** Phase 2 answers "how do I structure code well." Phase 1 answers a different, earlier question: "what are the *things* my code should be structured around." Skip it and you'll naturally build one shared `Order` type used by placing an order, kitchen prep, delivery, and billing — but those four consumers don't actually agree on what an order *is*. The kitchen cares about items and prep time, delivery cares about address and courier assignment, billing cares about money and tax. Model it as one shared entity and every change risks breaking three unrelated things — a God-object failure that no amount of clean layering inside Phase 2 can fix, because the mistake was deciding there's one `Order` in the first place, not how that `Order` is coded.

Concretely, what this phase buys you:
- It tells you where module boundaries go — the exact folder structure Phase 2 asks you to build (`modules/orders`, `modules/delivery`, etc.). Without it you're guessing at boundaries mid-implementation, and guesses made while writing code are sticky because nobody wants to redo working code.
- It's the reason `identity`/`notifications` get a thin service while `orders`/`delivery` get full DDD (the roadmap's "judgment call" in the intro) — that classification only makes sense once you've named your subdomains and reasoned about which are core to the business vs. generic plumbing.
- It's what Phase 9 (service extraction) uses to decide extraction order later.

Of everything in this roadmap, DDD strategic design (bounded contexts, ubiquitous language, context mapping) is arguably the most transferable skill outside this project — it's the part senior engineers get paid to do well, and it's underexposed relative to tactical patterns (aggregates, repositories), which tutorials cover to death.

**Right-sizing.** The formal `docs/context-map.md` deliverable below is the full version. If the goal is learning architecture rather than shipping a durable reference doc, compress this to an afternoon: sketch the 6 modules, write one sentence of ubiquitous-language conflict per pair that touches (e.g. "order" means something different to `orders` vs `delivery` vs `payments`), and classify each module core/supporting/generic. That's enough to inform Phase 2's structure without turning it into a documentation exercise — treat it as revisable, not a spec to get perfectly right up front.

**You build.** Documentation, not code. A context map, a ubiquitous language glossary, and a subdomain classification that tells you how much architecture each module deserves.

**Concepts.**
- **Ubiquitous language** — and why "order" means four different things to a customer, a restaurant, a courier, and an accountant
- **Bounded contexts** — the same word, different models, deliberately not unified
- **Subdomain classification** — core (Delivery matching, Pricing), supporting (Catalog, Orders), generic (Identity, Notifications)
- Domain / subdomain / bounded context — three words people use interchangeably and shouldn't
- **Context mapping patterns** — shared kernel, customer–supplier, conformist, anticorruption layer, open-host service, published language, separate ways
- Event storming as a discovery technique
- Mapping contexts → modules → future services

**Deliverable.** `docs/context-map.md` with: each bounded context, its ubiquitous language, its classification, and its relationship to every neighbour. Phase 9's extraction order comes directly from this document.

**Done when.** You can point at your context map and say which two modules you'd extract first and why — and the answer is about coupling, not about which one sounds hardest.

---

## Phase 2 — Clean architecture & DDD tactical

**~5–6 weeks**

**Goal.** The core phase. Build a domain layer that doesn't know Elysia, Drizzle, or HTTP exist — and hand-build the composition root that wires it all together.

**You build.** Six modules per your context map: `identity`, `catalog`, `orders`, `delivery`, `payments`, `notifications`. Placing an order works end to end, synchronously, with zero async machinery. `orders` and `delivery` get full tactical DDD; `identity` and `notifications` deliberately stay as thin services — and you write down why.

**Target structure.**

```
src/
  modules/orders/
    domain/                 # zero framework imports, zero I/O
      order.ts                    aggregate root, state transitions
      money.ts, address.ts        value objects
      order-events.ts             domain events
      order.repository.ts         interface only
    application/            # imports domain only
      place-order.use-case.ts
    infrastructure/         # imports domain + application
      drizzle-order.repository.ts
      in-memory-order.repository.ts
    adapters/http/          # imports application only
      orders.routes.ts            the only file that knows Elysia exists
  composition-root.ts
```

**Clean Architecture.**
- The dependency rule — dependencies point inward, always
- Layers: domain → application (use cases) → adapters → infrastructure
- **Ports & adapters** — driving ports (use cases) vs driven ports (repositories, gateways)
- **The composition root, built by hand** — plain `new X(y, z)` wiring, explicit and greppable; Awilix as an escape hatch if it outgrows a single file
- Dependency Inversion in practice, not as a slogan
- Mapping between layers: domain model ≠ Drizzle row ≠ DTO, and when collapsing them is acceptable
- Architecture tests enforcing the dependency rule in CI (`eslint-plugin-boundaries` for import rules, `ts-arch` for assertions that read as tests)

**DDD tactical.**
- **Entities** vs **Value Objects** — `Money`, `Address`, `GeoPoint`, `TimeWindow`, `OrderId`
- **Aggregates** and aggregate roots — the hardest thing in DDD to get right
- Aggregate design rules: reference other aggregates by ID, one aggregate per transaction
- **Domain events** raised inside the aggregate
- **Repositories** — one per aggregate root, an interface owned by the domain
- **Domain services** — logic that belongs to no single entity
- **Factories** for complex construction
- **Specification** pattern for composable rules
- Always-valid vs deferred-validation domain models
- Anemic vs rich domain model — and how to tell which one you actually wrote

**Elysia in depth (the framework mastery target).**
- Plugin architecture, plugin scoping, and instance deduplication
- Lifecycle hooks: `onRequest`, `derive`, `resolve`, `onBeforeHandle`, `onAfterHandle`, `onError`
- `derive` vs `resolve` and where request-scoped dependencies belong
- The `macro` system for reusable, typed route-level behavior
- Type-level method chaining, and why handler order affects inference
- Building your own guard and middleware pipeline
- Keeping adapters thin — the one discipline Elysia will not enforce for you

**SOLID & GoF, applied.**
- **Strategy** — pricing rules, delivery fee calculation
- **State** — order lifecycle transitions
- **Factory**, **Builder**, **Adapter**, **Decorator**, **Observer**
- Each one introduced because the domain demanded it, never as an exercise

**Testing focus.** The payoff phase. A pure domain layer means test-first is now the natural way to work: aggregates, value objects, pricing strategies, and the order state machine all test in milliseconds with zero I/O — and `bun:test` makes that loop nearly instant. Build in-memory fake repositories against the same ports as the real ones, and write **one shared contract test suite that runs against both the fake and the Drizzle adapter** — without it, your fast tests will quietly lie to you. Introduce test data builders (`anOrder().withTwoItems().paid().build()`) now, before setup code outgrows production code.

**Done when.** Your domain layer imports nothing from Elysia, Drizzle, or `node_modules` except types — and an architecture test fails the build if that ever changes.

---

## Phase 3 — Persistence under concurrency

**~2–3 weeks**

**Goal.** Learn where correctness actually breaks, by writing tests that deliberately provoke races — and discover that aggregate boundaries and transaction boundaries are the same thing.

**You build.** Courier assignment that cannot double-book. Menu item stock reservation. Order state transitions that survive concurrent updates.

**Concepts.**
- **Aggregate = consistency boundary = transaction boundary** — the rule that makes Phase 2's design pay off
- Transactions and isolation levels — where each one leaks
- Optimistic locking via an explicit `version` column, pessimistic locking, and when each fits
- **Unit of Work, hand-built** — Drizzle gives you no dirty tracking, so a request-scoped transaction threaded through `derive` is yours to write
- Eventual consistency *between* aggregates, strong consistency *within* one
- Indexing strategy, `EXPLAIN ANALYZE`, query plans
- **UUIDv7 primary keys** (`Bun.randomUUIDv7`) — time-sortable, far better index locality than v4
- N+1 detection — including the row-to-domain-model mapping trap
- Connection pooling, pool exhaustion, PgBouncer
- ⚠️ PgBouncer in transaction mode vs prepared statements — a real interaction to get right with `Bun.sql`
- Zero-downtime schema change (expand/contract)
- Schema-per-context separation — the rehearsal for database-per-service

**Testing focus.** Concurrency tests: fire N parallel requests at the same courier, assert exactly one wins. These run against real Postgres and they are the ones that teach.

**Done when.** You can demonstrate with a failing test why `READ COMMITTED` lets two couriers claim the same order — then fix it twice, once optimistically and once pessimistically.

---

## Phase 4 — Public API & security

**~3–4 weeks**

**Goal.** Design an API that four different client types can live with, then lock it down. The API is an adapter — the domain must not notice it exists.

**You build.** Customer, restaurant, courier, and admin surfaces. A signed payment-provider webhook endpoint. Published OpenAPI document, generated rather than written.

**Concepts.**
- REST maturity, resource modeling
- **TypeBox schemas as the single source of truth** — validation, static types, and OpenAPI from one definition
- DTOs as a published contract, decoupled from the domain model
- **Eden** — end-to-end type-safe clients with no codegen step
- Versioning strategy
- Cursor vs offset pagination
- RFC 9457 problem-details error contracts; mapping domain errors to HTTP via `onError` without leaking the domain
- Webhooks: signature verification, retries, replay protection, ordering
- **Anticorruption layer** around the payment provider's model
- JWT vs opaque tokens, refresh rotation, revocation
- `Bun.password` (argon2id) for credential hashing — no native module to compile
- OAuth2 / OIDC
- RBAC and ABAC
- Multi-tenancy isolation (customer / restaurant / courier / admin)
- OWASP Top 10, input validation
- Secrets management and rotation
- PII handling, GDPR deletion

**Testing focus.** An authorization matrix — role × resource × ownership — is the highest-value suite in the whole project. Write these test-first; authorization is pure logic with an enormous branch count and a very bad failure mode.

**Done when.** No courier can read another courier's deliveries, and a test proves it for every endpoint rather than for the one you remembered.

---

## Phase 5 — Going asynchronous (still one deployable)

**~3–4 weeks**

**Goal.** Introduce the broker and every hard problem it brings, while everything still runs in one process and one debugger.

**You build.** Domain events from Phase 2 now leave the process. `OrderPlaced` is published to Redpanda via a transactional outbox; notifications and analytics consume it.

**Concepts.**
- **Domain events vs integration events** — the distinction most teams miss, and why publishing your domain model is a mistake you can't take back
- Sync vs async communication — when each is genuinely correct
- Event vs command vs document messages
- **Published language** — the schema your other contexts consume
- Schema registry, schema evolution, forward/backward compatibility
- **Transactional outbox** — the fix for the dual-write problem
- CDC (Debezium)
- Idempotency keys and consumer-side dedupe
- At-least-once vs exactly-once, and what "exactly-once" really means
- Consumer groups, offset management, rebalancing
- Dead letter queues
- Retry with exponential backoff + jitter
- Consistency models: eventual consistency, read-your-writes
- Running a background consumer alongside an Elysia server in one Bun process — and shutting both down cleanly

**Testing focus.** This is where test suites go flaky. Build a polling `waitUntil` helper and ban `sleep()` outright. Run Redpanda in Testcontainers. Snapshot-test integration event payloads — they are your published contract, long before any service is extracted.

**Done when.** You kill the broker mid-order, restart it, and no event is lost or applied twice. And your domain events and integration events are different types, in different folders.

---

## Phase 6 — Sagas & compensating transactions

**~2–3 weeks**

**Goal.** Coordinate a business process that spans multiple aggregates and can fail at any step.

**You build.** `place order → reserve items → authorize payment → assign courier → capture payment`, with a compensating action for every step. Build it once as choreography, then once as orchestration, and write down which you'd pick and why.

**Concepts.**
- Saga pattern: orchestration vs choreography
- **Process managers** as a DDD building block, and saga state as its own aggregate
- Compensating transactions and semantic rollback
- Why sagas exist: one transaction per aggregate, from Phase 3
- Distributed locking (Redlock, Postgres advisory locks) and its failure modes
- Leader election
- Timeouts, escalation, and stuck-saga detection

**Testing focus.** Fault injection — force each step to fail in turn, assert the system lands in a consistent state. One test per failure point, no exceptions.

**Done when.** Payment authorization failing *after* courier assignment releases the courier every single time, including when the compensating step itself fails.

---

## Phase 7 — CQRS, event sourcing & polyglot persistence

**~4–5 weeks**

**Goal.** Split the write model from the read model, and let each side use the store that fits it.

**You build.** Restaurant search (geo + cuisine + rating + open-now) served from a projection, not from the orders database. The `Order` aggregate becomes event-sourced, and its timeline is reconstructed from history. **The command and query buses are yours to write** — there is no framework module to install, which turns out to be about 200 lines and a much better education.

**Concepts.**
- CQRS; hand-built command and query buses, with middleware for logging, validation, and transactions
- **Event sourcing on an aggregate** — the natural endpoint of Phase 2's domain events
- Snapshots, replay, projection rebuild
- Event versioning and upcasting
- Read models as denormalized, disposable views
- Polyglot persistence: Postgres (writes), Redis/Valkey (cache), OpenSearch (search), ClickHouse (analytics), S3/MinIO (media)
- Geospatial queries — PostGIS, geohashing, "restaurants near me"
- Cache-aside vs write-through vs write-behind
- TTL strategy and invalidation
- Cache stampede protection
- Redis data structures beyond `GET`/`SET`
- Partitioning the event store

**Testing focus.** Event-sourced aggregates test beautifully as `Given(past events) → When(command) → Then(new events)`. Go test-first here — it's the sweet spot of the whole project. Projection tests replay a fixed event log and assert the read model.

**Done when.** You can drop the entire search index and rebuild it from the event log, with a test that does exactly that.

---

## Phase 8 — Observability & resilience

**~2–3 weeks**

**Goal.** Be able to see *across* a boundary before you create more of them. Doing this before extraction is the whole trick — most people do it after, and debug blind for months.

**You build.** OpenTelemetry traces spanning HTTP → Redpanda → consumer. Grafana dashboards with RED metrics. Circuit breakers around the payment provider.

⚠️ **The one place Bun costs you.** OpenTelemetry's Node auto-instrumentation leans on `async_hooks` and monkey-patching, and Bun's support for it has historically been partial. Budget for **manual instrumentation** — explicit spans at your ports, context propagated by hand across the broker. Verify early; this is the phase most likely to need a workaround. The consolation is that manual instrumentation teaches you what auto-instrumentation was hiding.

**Concepts.**
- Distributed tracing, span context propagation across the broker
- Instrumenting at the port boundary — a genuine payoff from Clean Architecture
- Correlation IDs
- Structured logging, log levels that mean something
- RED and USE metrics (Prometheus + Grafana)
- SLI / SLO / error budgets
- Health vs readiness vs liveness probes
- Graceful shutdown and in-flight request draining — hand-wired for both the Elysia server and the Kafka consumer
- **Circuit breaker**, **bulkhead**, **timeout**, **retry**, **fallback** — implemented in the adapter layer, invisible to the domain
- Graceful degradation — what FoodFleet does when payments are down

**Testing focus.** Fault injection with a network proxy: add 5s latency to the payment provider, assert the circuit opens and the fallback fires. Resilience you haven't tested is resilience you don't have.

**Done when.** One trace ID follows an order from the customer's HTTP request all the way to the courier's push notification.

---

## Phase 9 — Extraction: contexts → services

**~4–5 weeks**

**Goal.** Split out real services and pay the real costs. Your context map from Phase 1 tells you the order; if it was right, this phase is mechanical rather than traumatic.

**You build.** `search` first (read-only, independently scalable, low blast radius). Then `delivery` (a core subdomain that owns its own data and has a genuinely different scaling profile). An API gateway / BFF in front. **Everything else stays in the monolith, deliberately.**

**Concepts.**
- **Monorepo, finally earned** — Bun workspaces, shared packages, and the "shared everything" trap you can now recognize because you have real contexts to violate
- **A service is a subset of modules plus a new composition root** — the clearest possible demonstration of why Phase 2 mattered
- **Bounded context → service** — the only defensible service boundary
- Revisiting the context map with real coupling data
- **Anticorruption layers** between services, now load-bearing
- **Open-host service** and **published language** in practice
- **Shared kernel** — the one you'll be tempted by and should mostly resist
- Strangler-fig extraction
- Database-per-service
- Querying across services without joins (composition, duplication, CQRS views)
- API Gateway and BFF patterns
- Typed internal RPC — Eden for Elysia-to-Elysia, or gRPC/ConnectRPC for language-neutral contracts
- GraphQL federation
- Consumer-driven contract testing
- Service discovery
- Service-to-service auth (mTLS, internal tokens)
- Avoiding distributed transactions entirely

**Testing focus.** Contract tests become load-bearing — they are now the only thing stopping you from breaking your own services. A breaking change must fail the *producer's* CI, not the consumer's.

**Done when.** You can deploy `search` alone, and a breaking change to its published language fails CI before it reaches anyone.

---

## Phase 10 — High load & performance

**~4–5 weeks**

**Goal.** Stop guessing. Measure, find the real bottleneck, fix it, prove it moved.

**You build.** A load-test suite simulating a Friday-evening surge. Live courier tracking over WebSockets for ~10k concurrent clients — Elysia's WebSocket support sits directly on `Bun.serve`, which is where this stack earns its keep. A rate limiter that holds under distributed load.

**Concepts.**
- Load testing, thresholds as CI gates
- Profiling on Bun: `--inspect` with Chrome DevTools, heap snapshots, `--smol`
- ⚠️ clinic.js and most flame-graph tooling are Node-only — the profiling story here is thinner, so learn Bun's before you need it
- Backpressure
- Little's Law, and why p99 explodes near saturation
- Rate limiting: token bucket, sliding window, distributed via Redis
- Horizontal scaling and statelessness; why sticky sessions are a trap
- Worker threads for CPU-bound work
- Batching, connection reuse, keep-alive, HTTP/2
- WebSockets at scale, Redis pub/sub fan-out, SSE vs WS
- Load shedding
- Read replicas, sharding, partitioning
- **The cost of clean architecture** — measure the mapping-layer overhead honestly, and decide where it isn't worth paying

**Testing focus.** Performance budgets as assertions. A p99 regression should fail a build the same way a broken test does.

**Done when.** You have a written, measured explanation of your system's bottleneck, with before/after graphs.

---

## Phase 11 — Production operations

**~3–4 weeks**

**Goal.** Run it like it has users.

**You build.** Kubernetes manifests and Helm charts, autoscaling on real metrics, a canary deploy, and a chaos experiment that kills a broker during peak load.

**Concepts.**
- Container images from `bun build --compile` — a standalone binary in a distroless base
- Kubernetes, Helm
- HPA on custom metrics
- Blue-green and canary deploys
- Feature flags and progressive rollout
- Automated rollback
- Chaos engineering
- Runbooks and incident response
- Cost awareness — what your architecture actually costs to run

**Testing capstone.** Mutation testing to find out which of your thousands of tests are worthless. Property-based testing on pricing and geo math. Both will humble you, which is the point.

**Done when.** You kill a random pod during a load test and the SLO holds.

---

## The testing thread

Not TDD as a religion. Test-first only where it pays — which, once you have a clean domain layer, is a much larger surface than it was.

**Write the test first when:** the logic is pure and branch-heavy. Aggregates and value objects (Phase 2), pricing and delivery-fee strategies (Phase 2), the order state machine (Phase 2), authorization rules (Phase 4), retry/backoff policies (Phase 5), event-sourced aggregates (Phase 7). In every one, the test is easier to write than the code, and enumerating cases up front *is* the design work.

**Write the test after when:** you're wiring adapters, learning an unfamiliar library, or exploring. Routes, repositories, Kafka consumers, infrastructure.

**The technique that makes it all work:** in-memory fake adapters behind the same ports as the real ones, plus **one shared contract test suite run against both**. Sub-millisecond use-case tests with real behavior and no mocks. Without the shared suite the fakes drift and your fast tests become decorative. Manual composition helps here — swapping an adapter is a different argument to a constructor, not a container override.

**Don't test the framework.** Test use cases directly by constructing them. Routes and plugins get thin integration tests.

**Skills that compound, introduced in order:**

| Phase | Skill |
|---|---|
| 0 | Testcontainers; a fast CI loop |
| 2 | Domain tests with zero I/O; in-memory fakes; port contract test suites; test data builders; architecture tests |
| 3 | Concurrency tests that provoke real races |
| 4 | Authorization test matrices |
| 5 | `waitUntil` polling instead of `sleep`; integration event snapshots |
| 6 | Fault injection per saga step |
| 7 | Given/When/Then event tests; projection replay tests |
| 8 | Network-level fault injection |
| 9 | Consumer-driven contract tests |
| 10 | Performance budgets as assertions |
| 11 | Mutation testing; property-based testing |

**Things that cannot be test-driven, and what replaces them:** performance characteristics (load tests with SLO thresholds), Kubernetes and CI/CD (post-deploy smoke tests), observability (verify traces by hand), indexing and sharding (benchmarks and query plans). Knowing this boundary is itself worth learning.

---

## The stack

### Decided

| Area | Choice | Note |
|---|---|---|
| Runtime | **Bun** | Executes TypeScript directly; no build step in dev |
| Language | **TypeScript 7** | Typechecking only — fall back to 5.x with zero code changes |
| HTTP framework | **Elysia** | No decorators, no DI container, no `reflect-metadata` |
| Dependency injection | **Hand-built composition root** | Awilix as an escape hatch if it outgrows one file |
| Project shape | **Single application** | Bun workspaces deferred to Phase 9 |
| Database | **Postgres** + PostGIS | |
| Data access | **Drizzle** + `Bun.sql` driver | Query builder, not an ORM — see the caveat below |
| Migrations | **drizzle-kit** | |
| Primary keys | **UUIDv7** via `Bun.randomUUIDv7` | Time-sortable; much better index locality than v4 |
| Pooling | **PgBouncer** | Phase 3; watch the prepared-statement interaction |
| Event store | **A Postgres table you build yourself** | Building it is the lesson |
| Broker | **Redpanda** | Kafka-compatible, no ZooKeeper, built-in schema registry |
| Tests | **`bun:test`** | Native, Jest-compatible API, very fast |
| Validation | **TypeBox** | Elysia-native; one schema yields validation + types + OpenAPI |
| Password hashing | **`Bun.password`** (argon2id) | No native module to compile |
| Lint / format | **Biome** | ESLint kept only for architecture rules |
| Arch enforcement | **eslint-plugin-boundaries**, **ts-arch** | dependency-cruiser deliberately skipped for now |
| Git hooks | **lefthook** | |
| Container build | **`bun build --compile`** → distroless | Standalone binary, tiny image |
| CI | **GitHub Actions** | |

**Changed from the NestJS plan:** NestJS + Fastify → Elysia · Zod → TypeBox (Elysia-native, free OpenAPI) · Vitest → `bun:test` (native, faster) · Nest DI → hand-built composition root.

**Not used:** decorators of any kind, `class-validator`, dependency-cruiser, any monorepo tooling before Phase 9.

### Where Bun-native was the right call — and where it wasn't

**Adopted, clear wins:** `Bun.sql` (Drizzle has a first-class driver), `bun:test` (fast, zero config), `Bun.password` (no native compile step), `Bun.randomUUIDv7` (better index locality), built-in `.env` loading (no dotenv), `bun --hot` (no nodemon or tsx), `bun build --compile` (a genuinely great container story).

**Deliberately not Bun-native:**
- **Kafka client** — no Bun-native option exists. This is the compatibility item to verify earliest in Phase 5; native bindings are the usual break point.
- **OpenTelemetry** — auto-instrumentation depends on Node internals Bun may not fully provide. Plan for manual instrumentation in Phase 8.
- **Profiling** — Bun's tooling is thinner than Node's. Phase 10 concern.
- **Redis client** — Bun ships a native client, but `ioredis` has cluster support, pattern pub/sub, and Lua scripting you'll likely want by Phase 10. Evaluate at Phase 7.

### The Drizzle caveat

Drizzle is a query builder, not a Data Mapper. There is no identity map, no unit of work, no dirty tracking, no lazy loading. For Phases 2 and 3 that means writing aggregate persistence by hand: load rows → reconstitute the domain object → mutate it → serialize the whole aggregate back, with an explicit `version` column for optimistic locking.

That is more work than an ORM would be, and it is also the version of persistence that teaches you what an ORM was doing. Accept the cost knowingly — and keep the mapper in the infrastructure layer where it belongs, so the domain never learns that Drizzle exists.

### Deferred — and what forces each one

| Decision | Forced by |
|---|---|
| Kafka client library | Phase 5 — verify Bun compatibility early |
| Event schema format (Protobuf / Avro / JSON Schema) | Phase 5 |
| Search store | Phase 7 — consider Postgres FTS first, so you learn why you needed one |
| Cache store and client | Phase 7 — `Bun.redis` vs `ioredis` |
| Analytics store | Phase 7 |
| Object storage | Phase 7 |
| Circuit breaker library | Phase 8 |
| Observability backend | Phase 8 |
| Internal RPC — Eden vs gRPC/ConnectRPC | Phase 9 |
| Contract testing tool | Phase 9 |
| Identity provider | Phase 9 — hand-roll JWT until then |
| Load testing tool | Phase 10 |
| Local Kubernetes | Phase 11 |
| Feature flags | Phase 11 |

---

## What to delete now

```
apps/api-gateway/      # empty scaffold
apps/orders-worker/    # empty scaffold
```

Keep `infra/docker-compose.yaml` as the starting point for Phase 0 — swap Kafka for Redpanda while you're in there.
