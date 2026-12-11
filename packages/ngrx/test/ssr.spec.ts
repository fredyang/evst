import {
  ApplicationInitStatus,
  createEnvironmentInjector,
  ErrorHandler,
  PLATFORM_ID,
  runInInjectionContext,
  ɵINJECTOR_SCOPE,
} from "@angular/core";
import { props } from "@ngrx/store";
import { firstValueFrom } from "rxjs";
import { afterEach, expect, it } from "vitest";
import { events, evst, provideEvstStore } from "../src/index.js";
import { runWithEvstSsr } from "../src/ssr.js";

const fromSsrPage = events("SSR Page", {
  userIdentified: props<{ id: string }>(),
});

const ssrFeature = evst("ssrUser", { id: "" }).state((on) => ({
  identifyUser: on(fromSsrPage.userIdentified, (_state, { id }) => ({ id })),
}));

const injectors: ReturnType<typeof createEnvironmentInjector>[] = [];

afterEach(() => {
  for (const injector of injectors.splice(0).reverse()) {
    if (!injector.destroyed) injector.destroy();
  }
});

function createServerApp() {
  const injector = createEnvironmentInjector(
    [
      { provide: ɵINJECTOR_SCOPE, useValue: "root" },
      { provide: PLATFORM_ID, useValue: "server" },
      ErrorHandler,
      provideEvstStore({ devtools: false }),
      ssrFeature.provide(),
    ],
    null!,
  );
  injectors.push(injector);
  (
    injector.get(ApplicationInitStatus) as unknown as {
      runInitializers(): void;
    }
  ).runInitializers();
  return injector;
}

const tick = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

it("isolates concurrent SSR requests wrapped with runWithEvstSsr()", async () => {
  const handleRequest = (userId: string, delayMs: number) =>
    runWithEvstSsr(async () => {
      const injector = createServerApp();
      const idSignal = runInInjectionContext(injector, () =>
        ssrFeature.views.id.signal(),
      );

      // Publish outside an injection context and interleave with another request.
      fromSsrPage.userIdentified.publish({ id: userId });
      await tick(delayMs);

      const observed = await firstValueFrom(ssrFeature.views.id.observable());
      const value = idSignal();
      injector.destroy();
      return { value, observed };
    });

  const [reqA, reqB] = await Promise.all([
    handleRequest("user-A", 20),
    handleRequest("user-B", 5),
  ]);

  expect(reqA).toEqual({ value: "user-A", observed: "user-A" });
  expect(reqB).toEqual({ value: "user-B", observed: "user-B" });
});

it("does not collide on PLATFORM_ID=server without runWithEvstSsr() and supports injected views", async () => {
  const first = createServerApp();
  const second = createServerApp();

  const firstSignal = runInInjectionContext(first, () =>
    ssrFeature.views.id.signal(),
  );
  const secondSignal = runInInjectionContext(second, () =>
    ssrFeature.views.id.signal(),
  );

  // Publishing inside an injection context uses that injector's Store.
  runInInjectionContext(first, () =>
    fromSsrPage.userIdentified.publish({ id: "first" }),
  );
  runInInjectionContext(second, () =>
    fromSsrPage.userIdentified.publish({ id: "second" }),
  );

  expect(firstSignal()).toBe("first");
  expect(secondSignal()).toBe("second");

  const firstObs = await runInInjectionContext(first, () =>
    firstValueFrom(ssrFeature.views.id.observable()),
  );
  const secondObs = await runInInjectionContext(second, () =>
    firstValueFrom(ssrFeature.views.id.observable()),
  );
  expect(firstObs).toBe("first");
  expect(secondObs).toBe("second");

  // Outside an injection context without runWithEvstSsr(), publish fails clearly.
  expect(() => fromSsrPage.userIdentified.publish({ id: "outside" })).toThrow(
    "runWithEvstSsr",
  );
});

it("clears the SSR request store when its injector is destroyed", () => {
  runWithEvstSsr(() => {
    const injector = createServerApp();
    fromSsrPage.userIdentified.publish({ id: "ephemeral" });
    injector.destroy();
    expect(() => fromSsrPage.userIdentified.publish({ id: "after" })).toThrow(
      "provideEvstStore",
    );
  });
});
