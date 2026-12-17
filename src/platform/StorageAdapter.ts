/**
 * Persistence abstraction. The game only talks to this interface so a cloud
 * save backend (or native storage via Capacitor Preferences) can be swapped in
 * without touching game code.
 */
export interface StorageAdapter {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  /** Synchronous best-effort write used on page unload. */
  setSync?(key: string, value: string): void;
}

export class LocalStorageAdapter implements StorageAdapter {
  async get(key: string) { return localStorage.getItem(key); }
  async set(key: string, value: string) { localStorage.setItem(key, value); }
  async remove(key: string) { localStorage.removeItem(key); }
  setSync(key: string, value: string) { localStorage.setItem(key, value); }
}

export class MemoryStorageAdapter implements StorageAdapter {
  private m = new Map<string, string>();
  async get(key: string) { return this.m.get(key) ?? null; }
  async set(key: string, value: string) { this.m.set(key, value); }
  async remove(key: string) { this.m.delete(key); }
  setSync(key: string, value: string) { this.m.set(key, value); }
}
