import { configure } from '@testing-library/react';

// How long to wait for something to appear. One second, the default, is too short for the first
// page of a file on a busy computer. What never appears still fails.
configure({ asyncUtilTimeout: 5_000 });

// Newer Node versions define their own localStorage and sessionStorage, which
// hide the browser versions that jsdom provides.
const { window: browser } = (globalThis as unknown as { jsdom: { window: Window } }).jsdom;
for (const name of ['localStorage', 'sessionStorage'] as const) {
  Object.defineProperty(globalThis, name, { value: browser[name], configurable: true });
}

// jsdom lacks this; every browser since 2020 has it.
if (!Blob.prototype.arrayBuffer) {
  Blob.prototype.arrayBuffer = function arrayBuffer(this: Blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(this);
    });
  };
}
