# Enforcing event publisher ownership

An event should have one publishing call site. Publishing the same event from
multiple places—whether across different components, in separate handlers within
the same component, or across Tasks and effects—can indicate a command shared
across callers rather than a fact owned by one source.

## Failing example

Both components publish the same event from different boundaries. Each
publication is reported.

```ts
// ❌ don't do this
// collection-page.ts
function ngOnInit() {
  fromBooksPage.entered.publish();
}

// find-book-page.ts
function ngOnInit() {
  fromBooksPage.entered.publish();
}

// ✅ do this
// collection-page.ts
function ngOnInit() {
  fromCollectionPage.entered.publish();
}

// find-book-page.ts
function ngOnInit() {
  fromFindBookPage.entered.publish();
}
```

## Passing example

Each page declares and publishes its own entry event. A shared Task can
subscribe to both events when they require the same operation.

```ts
// ✅ do this
// collection-page.ts
function ngOnInit() {
  fromCollectionPage.entered.publish();
}

// find-book-page.ts
function ngOnInit() {
  fromFindBookPage.entered.publish();
}
```

### Multiple call sites in the same component

The rule checks call sites, not just files or components. Two handlers in the
same component publishing the same event are also reported:

```ts
// ❌ don't do this
// cart-drawer.component.ts
onCloseButtonClick() {
  fromCartDrawer.closed.publish();
}

onBackdropClick() {
  fromCartDrawer.closed.publish();
}
```

If both triggers represent the same fact, route them through a single method so
there is one `.publish()` call site. If they represent distinct facts, give each
trigger its own event:

```ts
// ✅ do this (same fact, one call site)
closeDrawer() {
  fromCartDrawer.closed.publish();
}

// ✅ or this (distinct facts)
onCloseButtonClick() {
  fromCartDrawer.closeButtonClicked.publish();
}

onBackdropClick() {
  fromCartDrawer.backdropClicked.publish();
}
```

### Multiple Tasks emitting the same event

With type-aware linting, calling the same event creator from multiple Tasks (or
from both a component `.publish()` and a Task callback) is also reported:

```ts
// ❌ don't do this
// cart.state.ts
notifyOnAdd: on(fromProductCard.addedToCart, (pipe) =>
  pipe(map(() => fromNotification.show({ message: "Added to cart" }))),
);

// checkout.state.ts
notifyOnOrder: on(fromOrdersApi.orderPlacedSuccess, (pipe) =>
  pipe(map(() => fromNotification.show({ message: "Order confirmed" }))),
);
```

Instead of modeling a reusable API (such as toasts, dialogs, or navigation) as a
shared event, call the service directly from each Task with
`{ dispatch: false }`:

```ts
// ✅ do this (call the service API directly)
// cart.state.ts
notifyOnAdd: on(
  fromProductCard.addedToCart,
  (pipe, toast = inject(ToastService)) =>
    pipe(tap(() => toast.show("Added to cart"))),
  { dispatch: false },
);

// checkout.state.ts
notifyOnOrder: on(
  fromOrdersApi.orderPlacedSuccess,
  (pipe, toast = inject(ToastService)) =>
    pipe(tap(() => toast.show("Order confirmed"))),
  { dispatch: false },
);
```

## Analysis scope

Type-aware linting also checks calls to EVST event creators inside Task and
NgRx effect callbacks, where an event can be emitted without an explicit
`.publish()` or `.dispatch()` call. This is a static check based on the
surrounding callback and cannot trace values through observable operators.

With type-aware linting (`parserOptions.project` or `projectService`), the rule
checks publishers throughout the TypeScript program and reports every
conflicting call in the file being linted. Each message lists all publisher
paths with line and column numbers. Imports with different aliases resolve to
the same event. Without a TypeScript program, the check covers only calls within
the current file.

Each reported call produces a separate navigable Problems entry in VS Code when
its file is linted. Paths within the message are plain text. After a publisher
is removed, the diagnostics clear on the next lint of the affected files. VS
Code may retain diagnostics in other files until those files are revalidated; a
project-wide ESLint run checks all files against the updated program.
Declaration files and external libraries are excluded, but other files included
by the TypeScript project are checked even if ESLint ignores them.
