import { within } from "@testing-library/react";

type BodyQueries = ReturnType<typeof within>;

/**
 * Testing Library's `screen`, but on the current `document.body`. The real one
 * binds to the body that exists when it is first imported, which is gone once
 * an earlier DOM test file has released its DOM (support/dom.ts).
 */
export const screen: BodyQueries = new Proxy({} as BodyQueries, {
  get: (_target, key) => Reflect.get(within(document.body), key),
});
