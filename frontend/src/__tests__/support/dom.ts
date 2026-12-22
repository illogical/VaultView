import { GlobalRegistrator } from "@happy-dom/global-registrator";

/**
 * A DOM for component tests: import this FIRST in a test file, before Testing
 * Library, React DOM or the store (ES modules evaluate in import order).
 *
 * `bun test` runs every file in one process, so the globals must go away when
 * the file is done, or backend tests that follow would see a fake window and
 * fetch. Call `releaseDom()` in `afterAll`.
 */

if (typeof document === "undefined") GlobalRegistrator.register({ url: "http://localhost/" });

// React only treats updates as test-driven (no act() warnings) when this is set.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Elements that `scrollIntoView` was called on, oldest first. happy-dom has no layout. */
export const scrolledInto: Element[] = [];
Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
  scrolledInto.push(this);
};

export async function releaseDom(): Promise<void> {
  if (GlobalRegistrator.isRegistered) await GlobalRegistrator.unregister();
}
