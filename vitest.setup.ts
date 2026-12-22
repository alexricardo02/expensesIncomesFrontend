import { AsyncLocalStorage } from "node:async_hooks";

// WHY: Next.js installs this global when its server boots. Some next/server
// code paths need it, and tests import that code without booting Next.
(globalThis as { AsyncLocalStorage?: typeof AsyncLocalStorage }).AsyncLocalStorage ??= AsyncLocalStorage;
