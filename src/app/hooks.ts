import { useCallback, useEffect, useState } from "react";
import { getRepos } from "../core/services";
import { normalizeGtin } from "../core/gtin";

export function useAsync<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [state, setState] = useState<{ data?: T; error?: Error; loading: boolean }>({ loading: true });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loader().then(
      (data) => !cancelled && setState({ data, loading: false }),
      (error) => !cancelled && setState({ error, loading: false }),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}

/** نقشه‌ی GTIN → نام فارسی. جست‌وجو همیشه با GTIN نرمال‌شده‌ی ۱۴ رقمی است. */
export function useProductMap(): Map<string, string> {
  const { data } = useAsync(() => getRepos().products.list(), []);
  const [map, setMap] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (data) setMap(new Map(data.map((p) => [normalizeGtin(p.gtin), p.name_fa])));
  }, [data]);
  return map;
}
