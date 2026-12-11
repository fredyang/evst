# Working in the EVST Repository

EVST is an event-first state management model over NgRx Store and Redux Toolkit,
organized around four primitives: **Event**, **View**, **State**, and **Task**.

## Monorepo Layout

- `packages/ngrx` (`@evst/ngrx-store`) — Angular 22 + NgRx 22 facade (`provideEvstStore`, `events`, `evst`, `view`, `task`, `bundle`).
- `packages/rtk` (`@evst/rtk`) — React 18/19 + Redux Toolkit 2 facade (`createEvstStore`, `events`, `emptyProps`, `props`, `evst`, `view`, `task`, `bundle`).
- `packages/eslint-plugin` (`@evst/eslint-plugin`) — Type-aware ESLint 9/10 rules (`evst.configs["evst-ngrx"]`, `evst.configs.rtk`).
- `examples/projects/` — Reference Books apps (`evst-ngrx-books`, `evst-rtk-books`, and plain NgRx/RTK/service comparisons).

Concise LLM references live in `llms.txt`, `packages/*/llms.txt`, and `packages/*/SKILL.md`.

## API Conventions

- **Events**: Define with `events(source, definitions)`. Group variables use the `fromSource` prefix (e.g., `fromBooksPage`, `fromBooksApi`); keys are camelCase past-tense facts (e.g., `entered`, `bookSelected`).
- **State & Views**: Model features with `evst(name, initialState)`. Chain `.view((builtInViews) => ({ ... }))`, `.state((on) => ({ ... }))`, and `.task((on, views) => ({ ... }))` (standalone `task((on) => ({ ... }))` and `bundle(...)` are also supported).
- **`@evst/ngrx-store` specifics**:
  - Consumer components read Views via `.signal()` (default) or `.observable()` with `AsyncPipe`, and publish via `.publish(...)` without injecting `Store`.
  - Tasks receive an RxJS event-filtered `pipe`, read state via `withLatestFrom(views.foo.observable())` (not `.signal()()`), and pass `{ dispatch: false }` when they do not emit outcome events.
  - Register once at root with `provideEvstStore()`, plus `.provide()` or `bundle(...).provide()`.
- **`@evst/rtk` specifics**:
  - Consumer components read Views via `.use()` and publish via `.publish(...)`.
  - State handlers support Immer mutations or returned immutable updates.
  - Tasks read Views via `.snapshot` and return an event, cleanup function, `undefined`, or a Promise (no `{ dispatch: false }` option).
  - Register with `createEvstStore(...)` or `store.provide(...)`.

## Preserving the Event-Driven Model

- **One event, one publisher**: Every event has a single publishing call site across components and Tasks/effects.
- **One fact, one event**: Do not call `.publish()` sequentially to orchestrate steps; emit one fact and let State and Task handlers react independently.
- **One handler per event per State**: Independent Tasks may respond to the same event.
- **Imperative services stay services**: Reusable UI APIs (toasts, dialogs, navigation, storage) should be called directly from Tasks rather than modeled as shared command events.
- **No manual View subscriptions** in Angular without automatic teardown and a documented lint suppression reason (`-- <reason>`).

## Keeping Docs & Rules in Sync

When changing public APIs, presets, or ESLint rules:

- Update the matching package `README.md`, `llms.txt`, `SKILL.md` (if present), and `packages/eslint-plugin/docs/rules/*.md`.
- Update or add unit tests and verify against the Books example apps.

## Verifying Changes

Run the narrowest relevant checks before finishing:

```sh
# Package unit tests
npm test --workspace @evst/ngrx-store
npm test --workspace @evst/rtk
npm test --workspace @evst/eslint-plugin

# Example app linting & tests
npm run lint:evst-ngrx-books
npm run lint:evst-rtk-books
npm run test:evst-ngrx-books
npm run test:evst-rtk-books

# Formatting & API docs
npm run format:check
npm run docs:api
```

State transitions can be tested directly via `state.reducer`; NgRx Task behavior can be tested via `state.effects` / `taskCollection.effects` inside an Angular `TestBed` injector.
