---
name: evst-rtk
description: Build and refactor React + Redux Toolkit state management using @evst/rtk and @evst/eslint-plugin following EVST event-first conventions (Events, Views, State, Tasks).
---

# Using `@evst/rtk`

Follow these conventions whenever creating, editing, or reviewing React code that uses `@evst/rtk`.

## Package & Imports

- Import `events`, `emptyProps`, `props`, `evst`, `view`, `task`, `bundle`, `createEvstStore`, and `clearEvstStore` from `@evst/rtk`.

## Event Modeling Rules

1. **Name event groups by source (`fromSource`)**: e.g., `fromBooksPage`, `fromBooksApi`, `fromCartDrawer`.
2. **Name event keys as past-tense facts**, not commands: `entered`, `bookSelected`, `orderSubmitted`.
3. **One event, one publisher**: Every event must have exactly one publishing call site across the entire project (both `.publish()` calls and Task outcome creators).
4. **One fact, one event**: Never call `.publish()` multiple times sequentially in one handler. Emit one fact and let State/Task handlers react independently.

## Defining Features with `evst()`

Prefer chaining Views, State, and Tasks on a single `evst()` definition:

```ts
export const booksState = evst("books", initialState)
  .view((builtInViews) => ({
    selectedBook: view(
      builtInViews.books,
      builtInViews.selectedId,
      (books, id) => books.find((b) => b.id === id) ?? null,
    ),
  }))
  .state((on) => ({
    storeBooks: on(fromBooksApi.loaded, (current, { books }) => {
      current.books = books;
      current.loading = false;
    }),
  }))
  .task((on, views) => ({
    load: on(fromBooksPage.entered, async () => {
      if (views.books.snapshot.length) return;
      return fromBooksApi.loaded({ books: await booksApi.load() });
    }),
  }));

export const booksViews = booksState.views;
```

- Immer mutations and returned immutable state updates are both supported in `.state()`.
- Read current View values inside Tasks using `views.foo.snapshot`.
- Return an event to dispatch it, a cleanup function to register teardown, or `undefined` to do nothing (no `dispatch: false` option is needed in `@evst/rtk`).
- Call reusable imperative services (toasts, dialogs, router) directly inside Tasks rather than modeling them as shared command events.

## Writing Components

- Read Views with `views.foo.use()` inside React components.
- Publish facts with `fromSource.eventName.publish(payload)`.
- Avoid direct `useSelector` / `useDispatch` in EVST components.

## Store Setup, Testing & Linting

- Create the store once via `createEvstStore(featureA, featureB)` and pass it to React Redux `<Provider store={store}>`. Use `store.provide(lazyFeature)` for lazy registration.
- Test state transitions purely with `featureState.reducer(state, event)`.
- Configure ESLint with `evst.configs.rtk` and exclude test files from the lint TypeScript project. Run ESLint after every change.
