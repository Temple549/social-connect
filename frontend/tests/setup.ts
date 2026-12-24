// Newer Node versions define their own localStorage and sessionStorage, which
// hide the browser versions that jsdom provides.
const { window: browser } = (globalThis as unknown as { jsdom: { window: Window } }).jsdom;
for (const name of ['localStorage', 'sessionStorage'] as const) {
  Object.defineProperty(globalThis, name, { value: browser[name], configurable: true });
}
