import {
  DestroyRef,
  PLATFORM_ID,
  inject,
  isDevMode,
  makeEnvironmentProviders,
  provideAppInitializer,
  type EnvironmentProviders,
} from "@angular/core";
import {
  Store,
  provideStore,
  type Action,
  type RootStoreConfig,
} from "@ngrx/store";
import {
  provideStoreDevtools,
  type StoreDevtoolsOptions,
} from "@ngrx/store-devtools";

/** @internal Per-request store adapter used by `@evst/ngrx-store/ssr`. */
export interface RequestStoreAdapter {
  hasContext(): boolean;
  get(): Store | undefined;
  set(store: Store | undefined): void;
}

let _store: Store | undefined;
let _requestStoreAdapter: RequestStoreAdapter | undefined;

/** @internal Registers the server-side per-request Store adapter. */
export function registerRequestStoreAdapter(
  adapter: RequestStoreAdapter | undefined,
): void {
  _requestStoreAdapter = adapter;
}

/** Configuration for the root EVST Store and development-time Redux DevTools. */
export type EvstConfig = RootStoreConfig<object> & {
  /** Omitted options use "EVST Store" in development; false disables DevTools. */
  devtools?: StoreDevtoolsOptions | false;
};

/**
 * Provides an empty NgRx root Store, development Redux DevTools, and EVST's
 * event publishing registration.
 *
 * Feature state belongs in `evst(...).provide()` or NgRx's `provideState()`.
 * The empty root reducer map means no reducer is registered directly at the
 * root; registered feature keys still form the Store's runtime state object.
 * Redux DevTools is registered only when Angular development mode is enabled,
 * using "EVST Store" when DevTools options are omitted. Supplied objects
 * and option factories are passed through to NgRx without merging defaults.
 * Pass `devtools: false` to omit it in development, or options such as
 * `{ name: "Books" }` to configure the browser extension connection.
 *
 * Event creator `.publish()` methods and state view methods use the Store
 * registered by this provider. One active Store is supported per loaded EVST module. A
 * second, different Store is rejected; concurrent SSR applications and
 * independent Stores require NgRx's own providers and an injected Store instead
 * of this provider and the shared `.publish()` methods.
 * Register once at the application root, replacing a separate `provideStore()`
 * call. Registration is cleared when its owning injector is destroyed.
 *
 * @param config - NgRx root Store configuration and optional DevTools options.
 * @returns Environment providers for the root Store, DevTools in development,
 * and EVST event publishing.
 * @example Configuring an application root Store
 * ```ts
 * const appConfig = {
 *   providers: [
 *     provideEvstStore({
 *       runtimeChecks: { strictActionSerializability: true },
 *       devtools: { name: "Books" },
 *     }),
 *     books.provide(),
 *   ],
 * };
 * ```
 */
export function provideEvstStore(
  config: EvstConfig = {},
): EnvironmentProviders {
  let { devtools, ...storeConfig } = config;
  // Default omitted options without overriding an explicit false or custom options.
  devtools ??= { name: "EVST Store" };
  return makeEnvironmentProviders([
    provideStore({}, storeConfig),
    ...(isDevMode() && devtools !== false
      ? [provideStoreDevtools(devtools)]
      : []),
    provideAppInitializer(() => {
      const store = inject(Store);
      const destroyRef = inject(DestroyRef);
      const isServer = inject(PLATFORM_ID, { optional: true }) === "server";

      if (_requestStoreAdapter?.hasContext()) {
        _requestStoreAdapter.set(store);
        destroyRef.onDestroy(() => {
          if (_requestStoreAdapter?.get() === store) {
            _requestStoreAdapter.set(undefined);
          }
        });
        return;
      }

      if (isServer) {
        return;
      }

      if (_store && _store !== store) {
        throw new Error(
          "EVST already has an active Store. Use NgRx providers and an injected Store for independent stores.",
        );
      }
      _store = store;
      destroyRef.onDestroy(() => {
        if (_store === store) {
          _store = undefined;
        }
      });
    }),
  ]);
}

/** @internal Publishes through the explicitly registered application store. */
export function publishEvent(event: Action): void {
  cachedStore().dispatch(event);
}

/** @internal Returns the active request Store (SSR), registered EVST Store, or injected Store. */
export function cachedStore(): Store {
  const requestStore = _requestStoreAdapter?.get();
  if (requestStore) {
    return requestStore;
  }
  if (_store) {
    return _store;
  }
  try {
    const injected = inject(Store, { optional: true });
    if (injected) return injected;
  } catch {
    // Outside an injection context with no registered EVST store.
  }
  throw new Error(
    "Register provideEvstStore() before using EVST events or views. For concurrent SSR, wrap each request with runWithEvstSsr() from '@evst/ngrx-store/ssr'.",
  );
}
