import { useSyncExternalStore } from "react";

/** مسیریاب مینیمال مبتنی بر hash (مناسب PWA و میزبانی ایستا بدون تنظیم سرور) */

function subscribe(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

const getHash = () => window.location.hash.slice(1) || "/";

export interface Route {
  path: string;
  query: URLSearchParams;
}

let cache: { hash: string; route: Route } | null = null;
function getRoute(): Route {
  const hash = getHash();
  if (cache?.hash !== hash) {
    const [path, qs = ""] = hash.split("?");
    cache = { hash, route: { path: path || "/", query: new URLSearchParams(qs) } };
  }
  return cache.route;
}

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, getRoute);
}

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (opts.replace) {
    window.location.replace(`#${to}`);
  } else {
    window.location.hash = to;
  }
}
