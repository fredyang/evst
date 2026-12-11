---
name: evst-ngrx-store
description: Build and refactor Angular + NgRx state management using @evst/ngrx-store and @evst/eslint-plugin following EVST event-first conventions (Events, Views, State, Tasks).
---

# Using `@evst/ngrx-store`

Follow these conventions whenever creating, editing, or reviewing Angular code that uses `@evst/ngrx-store`.

## Package & Imports

- Always import from `@evst/ngrx-store` (never deprecated `@evst/store` or `@evst/ngrx`).
- Import `emptyProps` and `props` from `@ngrx/store`.
- Core exports: `events`, `evst`, `view`, `task`, `bundle`, `provideEvstStore`.

## Event Modeling Rules

1. **Name event groups by source (`fromSource`)**: e.g., `fromCatalogPage`, `fromProductsApi`, `fromCartDrawer`.
2. **Name event keys as past-tense facts**, not commands: `addedToCart`, `entered`, `orderSubmitted`, `closed` (not `addToCart`, `enter`, `submitOrder`, `closeCart`).
3. **One event, one publisher**: Every event must have exactly one publishing call site across the entire project (both component `.publish()` calls and Task outcome creators).
   - If two handlers in one component represent the same fact, route both through one method.
   - If they represent different facts, define separate events.
4. **One fact, one event**: Never call `.publish()` multiple times sequentially in one handler. Emit one fact and let interested State/Task handlers react independently.
5. **Colocate events near their source** when practical (e.g., `navbar.events.ts` next to `navbar.component.ts`).

## Defining Features with `evst()`

Prefer chaining Views, State, and Tasks on a single `evst()` definition:

```ts
export const cartState = evst("cart", initialState)
  .view((builtInViews) => ({
    itemCount: view(builtInViews.items, (items) =>
      items.reduce((sum, item) => sum + item.quantity, 0),
    ),
  }))
  .state((on) => ({
    addCartItem: on(
      fromProductCard.addedToCart,
      (current, { product, quantity }) => ({
        ...current,
        items: [...current.items, { product, quantity }],
      }),
    ),
  }))
  .task((on, views) => ({
    saveToStorage: on(
      fromProductCard.addedToCart,
      (pipe, storage = inject(StorageService)) =>
        pipe(
          withLatestFrom(views.items.observable()),
          tap(([, items]) => storage.setItem("cart", items)),
        ),
      { dispatch: false },
    ),
  }));

export const cartViews = cartState.views;
```

- Use descriptive names for every handler in `.state((on) => ({ ... }))` and `.task((on, views) => ({ ... }))`.
- Never use removed `0.2.0` APIs (`state()`, `.extraViews()`, `.handle()`, `task.handle()`, `provideEvst()`).
- Inside RxJS Tasks, read state via `withLatestFrom(views.foo.observable())` — do not call `.signal()()` inside RxJS operators.
- Always pass `{ dispatch: false }` to Tasks that do not return outcome events.
- For reusable imperative APIs (toasts, dialogs, navigation, localStorage), inject the Angular service and call it directly inside a `{ dispatch: false }` Task instead of inventing shared command events.
- Keep purely local UI state (e.g., a component's mobile menu toggle) in a local Angular `signal()` rather than global EVST state.

## Writing Components

- Read Views via `.signal()` (default) or `.observable()` with `AsyncPipe`. Never manually `.subscribe()` to a View.
- Publish facts via `fromSource.eventName.publish(payload)`.
- Do not inject `Store` or call `store.select()` / `store.dispatch()` in EVST components.

## Registration & Testing

- Register `provideEvstStore()` once in `app.config.ts`, plus `featureState.provide()` or `bundle(...).provide()`.
- Test state transitions purely by calling `featureState.reducer(state, event)` in Vitest/Jest without `TestBed` or Store mocks.
- Configure ESLint with `evst.configs["evst-ngrx"]` (not removed `evst.configs.evst`) and exclude `*.spec.ts` from the lint TypeScript project. Run ESLint after every change to verify zero EVST warnings/errors.
