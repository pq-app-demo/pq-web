/** What the browser refused to keep, because storage is blocked or full. Lasts until a reload. */
const keptInMemory = new Map<string, string>();

export function readStored(key: string): string | null {
  const inMemory = keptInMemory.get(key);
  if (inMemory !== undefined) return inMemory;

  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
    keptInMemory.delete(key);
  } catch {
    keptInMemory.set(key, value);
  }
}

export function removeStored(key: string): void {
  keptInMemory.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage is blocked, so it never held the key
  }
}
