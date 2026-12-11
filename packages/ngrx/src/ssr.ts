import { AsyncLocalStorage } from "node:async_hooks";
import type { Store } from "@ngrx/store";
import { registerRequestStoreAdapter } from "./provide-evst.js";

interface RequestStoreContext {
  store: Store | undefined;
}

const requestStorage = new AsyncLocalStorage<RequestStoreContext>();

registerRequestStoreAdapter({
  hasContext: () => requestStorage.getStore() !== undefined,
  get: () => requestStorage.getStore()?.store,
  set: (store) => {
    const context = requestStorage.getStore();
    if (context) {
      context.store = store;
    }
  },
});

/**
 * Runs an Angular SSR request handler with an isolated EVST Store context.
 *
 * Wrap each incoming server request (for example around `angularApp.handle(req)`
 * or `renderApplication(...)`) so concurrent requests each bind their own
 * `provideEvstStore()` instance via Node's `AsyncLocalStorage`.
 *
 * @param fn - Server request handler or render callback.
 * @returns The return value (or Promise) of `fn`.
 * @example Wrapping an Angular SSR request handler
 * ```ts
 * import { runWithEvstSsr } from "@evst/ngrx-store/ssr";
 *
 * app.use((req, res, next) => {
 *   runWithEvstSsr(() =>
 *     angularApp
 *       .handle(req)
 *       .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
 *       .catch(next),
 *   );
 * });
 * ```
 */
export function runWithEvstSsr<Result>(fn: () => Result): Result {
  return requestStorage.run({ store: undefined }, fn);
}
