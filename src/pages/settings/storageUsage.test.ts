// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createIndexedDbRepositories } from "../../core/storage/repositories";
import { approximateValueBytes, estimateCacheStorage, estimateIndexedDb, estimateLocalStorage, loadStorageSnapshot, requestPersistentStorage } from "./storageUsage";

describe("تخمین مصرف حافظه", () => {
  afterEach(() => localStorage.clear());

  it("LocalStorage را تقریبی با اندازهٔ کلید و مقدار می‌شمارد", () => {
    localStorage.setItem("ab", "123");
    expect(estimateLocalStorage()).toMatchObject({ bytes: 10, status: "ok" });
  });

  it("Blob را با اندازهٔ واقعی و دادهٔ ساختاری را به‌صورت تقریبی می‌شمارد", () => {
    expect(approximateValueBytes({ text: "abc", blob: new Blob(["12345"]) })).toBeGreaterThanOrEqual(8);
    expect(approximateValueBytes(new Blob(["12345"]))).toBe(5);
  });

  it("Cache Storage را با اندازهٔ بدنهٔ Responseها تخمین می‌زند", async () => {
    const response = new Response("cached-body");
    const cache = { keys: async () => [new Request("https://invoice.openpharma.ir/app.js")], match: async () => response };
    const storage = { keys: async () => ["app-cache"], open: async () => cache } as unknown as CacheStorage;
    expect(await estimateCacheStorage(storage)).toMatchObject({ bytes: 11, status: "ok" });
  });

  it("IndexedDB را فقط‌خواندنی و بدون تغییر ساختار یا رکوردها تخمین می‌زند", async () => {
    const repos = createIndexedDbRepositories();
    await repos.companies.update({ id: "storage-test", code: "01", name: "Test" });
    const before = await repos.companies.list();
    const estimate = await estimateIndexedDb();
    expect(estimate.status).toBe("ok");
    expect(estimate.bytes).toBeGreaterThan(0);
    expect(await repos.companies.list()).toEqual(before);
  });

  it("Storage API را به‌عنوان مصرف کلی نگه می‌دارد و persisted را دقیقاً از نتیجهٔ مرورگر می‌گیرد", async () => {
    const storage = { estimate: vi.fn().mockResolvedValue({ usage: 50_000, quota: 100_000 }), persisted: vi.fn().mockResolvedValue(true), persist: vi.fn().mockResolvedValue(true) } as unknown as StorageManager;
    const snapshot = await loadStorageSnapshot(storage);
    expect(snapshot).toMatchObject({ usage: 50_000, quota: 100_000, persistent: true, persistentSupported: true });
    expect(await requestPersistentStorage(storage)).toBe(true);
    expect(storage.persist).toHaveBeenCalledTimes(1);
  });

  it("APIهای غایب را به‌صورت اندازه‌گیری‌ناپذیر گزارش می‌کند و خطا را منتشر نمی‌کند", async () => {
    const snapshot = await loadStorageSnapshot({} as StorageManager);
    expect(snapshot.usage).toBeNull();
    expect(snapshot.quota).toBeNull();
    expect(snapshot.persistent).toBeNull();
    expect(snapshot.persistentSupported).toBe(false);
  });
});
