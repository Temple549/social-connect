/** "1.10.0" as numbers; null if it is no version. */
function partsOf(version: unknown): number[] | null {
  return typeof version === 'string' && /^\d+\.\d+\.\d+$/.test(version)
    ? version.split('.').map(Number)
    : null;
}

/** Whether `version` is older than `minimum`. What cannot be read never counts as too old. */
export function isTooOld(version: unknown, minimum: unknown): boolean {
  const own = partsOf(version);
  const least = partsOf(minimum);
  if (!own || !least) return false;
  const difference = own.findIndex((part, n) => part !== least[n]);
  return difference !== -1 && own[difference] < least[difference];
}
