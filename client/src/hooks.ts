import { useCallback, useEffect, useState, useRef } from "react";
import { api } from "./api";
export function useResource<T>(path: string) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const epoch = useRef(0);
  const reload = useCallback(async () => {
    const current = ++epoch.current;
    setLoading(true);
    setError("");
    try {
      const result = await api<T>(path);
      if (current === epoch.current) setData(result);
    } catch (e) {
      if (current === epoch.current) setError((e as Error).message);
    } finally {
      if (current === epoch.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    void reload();
    return () => {
      epoch.current++;
    };
  }, [reload]);
  return { data, setData, error, loading, reload };
}
