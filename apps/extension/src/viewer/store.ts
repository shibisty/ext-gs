// Кэш данных игры в IndexedDB (карта мира строится секунды и весит пару мегабайт — второй раз не нужно выбирать
// папку игры). Хранилище принадлежит браузеру этого пользователя; при любой ошибке работаем без кэша.
const DB = 'gsv', STORE = 'cache';

function open(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    const db = await open();
    return await new Promise<T | null>((ok) => {
      const r = db.transaction(STORE).objectStore(STORE).get(key);
      r.onsuccess = () => ok((r.result as T) ?? null);
      r.onerror = () => ok(null);
    });
  } catch { return null; }
}

export async function cacheSet(key: string, value: unknown): Promise<void> {
  try {
    const db = await open();
    await new Promise<void>((ok) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => ok();
      tx.onerror = () => ok();
    });
  } catch { /* без кэша */ }
}

export async function cacheDelete(key: string): Promise<void> {
  try {
    const db = await open();
    await new Promise<void>((ok) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(key); tx.oncomplete = () => ok(); tx.onerror = () => ok(); });
  } catch { /* без кэша */ }
}
