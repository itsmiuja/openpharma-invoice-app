import { createIndexedDbRepositories, type Repositories } from "./storage/repositories";

let repos: Repositories | null = null;

/** Composition root: تنها نقطه‌ای که پیاده‌سازی ذخیره‌سازی انتخاب می‌شود */
export function getRepos(): Repositories {
  return (repos ??= createIndexedDbRepositories());
}
