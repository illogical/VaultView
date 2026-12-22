import { GlobalRegistrator } from "@happy-dom/global-registrator";

/**
 * A DOM for component tests: import this FIRST in a test file, before Testing
 * Library, React DOM or the store (ES modules evaluate in import order).
 *
 * `bun test` runs every file in one process, so the globals must go away when
 * the file is done, or backend tests that follow would see a fake window and
 * fetch. Call `ensureDom()` in `beforeAll` and `releaseDom()` in `afterAll`:
 * this module is evaluated only once, so a second DOM test file needs
 * `ensureDom()` to get a DOM back after the first released it. Query through
 * `./screen.js`, not Testing Library's `screen`, which stays bound to the
 * first document it saw.
 */

/** Elements that `scrollIntoView` was called on, oldest first. happy-dom has no layout. */
export const scrolledInto: Element[] = [];

/** Registers the DOM globals if they are missing, and stubs what happy-dom lacks. */
export function ensureDom(): void {
  if (typeof document === "undefined") GlobalRegistrator.register({ url: "http://localhost/" });
  // React only treats updates as test-driven (no act() warnings) when this is set.
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
    scrolledInto.push(this);
  };
}

ensureDom();

export async function releaseDom(): Promise<void> {
  if (GlobalRegistrator.isRegistered) await GlobalRegistrator.unregister();
}
