"use client";

import { useState, useEffect, useCallback } from "react";
import { api } from "./api";
import { UserProfile, Quest } from "@/types";
import { mockProfile, mockQuests } from "./mock";

// Run fetcher on mount and expose { data, loading, error, refetch }; on error, keep the fallback in `data` so the UI never goes blank.
function useLiveData<T>(fetcher: () => Promise<T>, fallback: T) {
  const [data, setData] = useState<T>(fallback);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetch = useCallback(async () => {
    try {
      setLoading(true);
      const result = await fetcher();
      setData(result);
      setError(null);
    } catch (e: any) {
      setError(e.message);
      // keep fallback data on error so UI still renders
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetch(); }, [fetch]);

  return { data, loading, error, refetch: fetch };
}

export function useProfile() {
  return useLiveData<UserProfile>(
    () => api.getProfile() as Promise<UserProfile>,
    mockProfile
  );
}

export function useQuests() {
  return useLiveData<Quest[]>(
    () => api.getQuests() as Promise<Quest[]>,
    mockQuests
  );
}
