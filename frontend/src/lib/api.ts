const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001";

export const USERS = {
  test: "dev-user-1",
  real: "douglas",
} as const;

export type UserMode = keyof typeof USERS;

export function getActiveUser(): string {
  if (typeof window === "undefined") return USERS.test;
  return localStorage.getItem("sage_user_mode") === "real" ? USERS.real : USERS.test;
}

export function setActiveUser(mode: UserMode) {
  localStorage.setItem("sage_user_mode", mode);
  window.location.reload();
}

export function getActiveMode(): UserMode {
  if (typeof window === "undefined") return "test";
  return (localStorage.getItem("sage_user_mode") as UserMode) || "test";
}

// Wrap fetch against API_URL with JSON content-type defaults, throwing on non-2xx with the response body as the error message.
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || `API error ${res.status}`);
  }
  return res.json();
}

export const api = {
  get userId() { return getActiveUser(); },

  getProfile: () =>
    request(`/users/${getActiveUser()}/profile`),

  getQuests: () =>
    request(`/quests/${getActiveUser()}`),

  generateWeeklyQuests: () =>
    request(`/quests/${getActiveUser()}/generate-weekly`, { method: "POST" }),

  sendLog: (message: string, logDate?: string) =>
    request(`/chat/log`, {
      method: "POST",
      body: JSON.stringify({ user_id: getActiveUser(), message, log_date: logDate ?? null }),
    }),

  confirmLog: (pendingParse: object) =>
    request(`/chat/confirm`, {
      method: "POST",
      body: JSON.stringify({ user_id: getActiveUser(), pending_parse: pendingParse }),
    }),

  bulkLog: (message: string) =>
    request(`/chat/bulk-log`, {
      method: "POST",
      body: JSON.stringify({ user_id: getActiveUser(), message }),
    }),

  onboardingTurn: (history: { role: string; content: string }[]) =>
    request(`/onboarding/turn`, {
      method: "POST",
      body: JSON.stringify({ clerk_id: getActiveUser(), history }),
    }),

  getGymHistory: () =>
    request(`/fitness/${getActiveUser()}/gym`),

  getGymPRs: () =>
    request(`/fitness/${getActiveUser()}/gym/prs`),

  getRuns: () =>
    request(`/fitness/${getActiveUser()}/runs`),

  syncStrava: () =>
    request(`/fitness/${getActiveUser()}/strava/sync`, { method: "POST" }),

  // Nutrition
  getNutritionToday: (logDate?: string) =>
    request(`/nutrition/${getActiveUser()}/today${logDate ? `?log_date=${logDate}` : ""}`),

  logNutritionDirect: (items: object[], logDate?: string) =>
    request(`/nutrition/${getActiveUser()}/log/direct`, {
      method: "POST",
      body: JSON.stringify({ items, log_date: logDate ?? null }),
    }),

  logNutritionText: (text: string, logDate?: string) =>
    request(`/nutrition/${getActiveUser()}/log/text`, {
      method: "POST",
      body: JSON.stringify({ text, log_date: logDate ?? null }),
    }),

  logNutritionPhoto: (file: File, logDate?: string) => {
    const form = new FormData();
    form.append("file", file);
    if (logDate) form.append("log_date", logDate);
    return fetch(`${API_URL}/nutrition/${getActiveUser()}/log/photo`, {
      method: "POST",
      body: form,
    }).then((r) => {
      if (!r.ok) throw new Error(`API error ${r.status}`);
      return r.json();
    });
  },

  deleteNutritionItem: (itemId: string) =>
    request(`/nutrition/${getActiveUser()}/items/${itemId}`, { method: "DELETE" }),

  patchNutritionItem: (itemId: string, fields: Record<string, number | string | null>) =>
    request(`/nutrition/${getActiveUser()}/items/${itemId}`, {
      method: "PATCH",
      body: JSON.stringify(fields),
    }),

  getRecentFoods: () =>
    request(`/nutrition/${getActiveUser()}/recent`),

  getNutritionTargets: () =>
    request(`/nutrition/${getActiveUser()}/targets`),

  updateNutritionTargets: (targets: Record<string, number>) =>
    request(`/nutrition/${getActiveUser()}/targets`, {
      method: "PUT",
      body: JSON.stringify(targets),
    }),

  getNutritionWeek: (endDate?: string) =>
    request(`/nutrition/${getActiveUser()}/week${endDate ? `?end_date=${endDate}` : ""}`),

  copyNutritionDay: (fromDate: string, toDate: string) =>
    request(`/nutrition/${getActiveUser()}/copy-day`, {
      method: "POST",
      body: JSON.stringify({ from_date: fromDate, to_date: toDate }),
    }),

  getWater: (logDate?: string) =>
    request(`/nutrition/${getActiveUser()}/water${logDate ? `?log_date=${logDate}` : ""}`),

  addWater: (amountMl: number, logDate?: string) =>
    request(`/nutrition/${getActiveUser()}/water`, {
      method: "POST",
      body: JSON.stringify({ amount_ml: amountMl, log_date: logDate ?? null }),
    }),

  // Food search (USDA)
  searchFoods: (q: string) =>
    request(`/nutrition/search?q=${encodeURIComponent(q)}`),

  // Custom foods
  getCustomFoods: () =>
    request(`/nutrition/${getActiveUser()}/custom-foods`),

  createCustomFood: (body: object) =>
    request(`/nutrition/${getActiveUser()}/custom-foods`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updateCustomFood: (id: string, body: object) =>
    request(`/nutrition/${getActiveUser()}/custom-foods/${id}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),

  deleteCustomFood: (id: string) =>
    request(`/nutrition/${getActiveUser()}/custom-foods/${id}`, { method: "DELETE" }),

  // Mindfulness
  getMindfulnessToday: (entryDate?: string) =>
    request(`/mindfulness/${getActiveUser()}/today${entryDate ? `?entry_date=${entryDate}` : ""}`),

  getMindfulnessHistory: (start?: string, end?: string) =>
    request(`/mindfulness/${getActiveUser()}/history${start ? `?start=${start}&end=${end}` : ""}`),

  upsertJournal: (body: { entry_date?: string; content?: string; prompt_used?: string; is_llm_enabled?: boolean }) =>
    request(`/mindfulness/${getActiveUser()}/journal`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  logMood: (score: number, tags?: string[], logDate?: string) =>
    request(`/mindfulness/${getActiveUser()}/mood`, {
      method: "POST",
      body: JSON.stringify({ score, tags: tags ?? [], log_date: logDate ?? null }),
    }),

  logMindfulnessSession: (body: {
    session_type: string; subtype?: string; duration_seconds: number;
    feeling_before?: number; feeling_after?: number; reflection_note?: string; session_date?: string;
  }) =>
    request(`/mindfulness/${getActiveUser()}/session`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  getMindfulnessWeek: (endDate?: string) =>
    request(`/mindfulness/${getActiveUser()}/week${endDate ? `?end_date=${endDate}` : ""}`),

  synthesizeWeek: (endDate?: string) =>
    request(`/mindfulness/${getActiveUser()}/synthesize${endDate ? `?end_date=${endDate}` : ""}`, { method: "POST" }),

  reframeEntry: (entryText: string) =>
    request(`/mindfulness/${getActiveUser()}/reframe`, {
      method: "POST",
      body: JSON.stringify({ entry_text: entryText }),
    }),

  getAffirmations: () =>
    request(`/mindfulness/${getActiveUser()}/affirmations`),

  createAffirmation: (text: string) =>
    request(`/mindfulness/${getActiveUser()}/affirmations`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),

  deleteAffirmation: (id: string) =>
    request(`/mindfulness/${getActiveUser()}/affirmations/${id}`, { method: "DELETE" }),

  generateAffirmations: () =>
    request(`/mindfulness/${getActiveUser()}/generate-affirmations`, { method: "POST" }),

  // Reading
  searchBooks: (q: string) =>
    request(`/reading/search?q=${encodeURIComponent(q)}`),

  getBooks: (status?: string) =>
    request(`/reading/${getActiveUser()}/books${status ? `?status=${status}` : ""}`),

  addBook: (body: object) =>
    request(`/reading/${getActiveUser()}/books`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  getBook: (bookId: string) =>
    request(`/reading/${getActiveUser()}/books/${bookId}`),

  updateBook: (bookId: string, body: object) =>
    request(`/reading/${getActiveUser()}/books/${bookId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  deleteBook: (bookId: string) =>
    request(`/reading/${getActiveUser()}/books/${bookId}`, { method: "DELETE" }),

  logReadingSession: (body: object) =>
    request(`/reading/${getActiveUser()}/sessions`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  deleteReadingSession: (sessionId: string) =>
    request(`/reading/${getActiveUser()}/sessions/${sessionId}`, { method: "DELETE" }),

  getReadingStats: () =>
    request(`/reading/${getActiveUser()}/stats`),

  getReadingGoal: () =>
    request(`/reading/${getActiveUser()}/goal`),

  setReadingGoal: (year: number, goalBooks: number) =>
    request(`/reading/${getActiveUser()}/goal`, {
      method: "PUT",
      body: JSON.stringify({ year, goal_books: goalBooks }),
    }),

  librarianByHistory: () =>
    request(`/reading/${getActiveUser()}/librarian/history`, { method: "POST" }),

  librarianByQuiz: (answers: object) =>
    request(`/reading/${getActiveUser()}/librarian/quiz`, {
      method: "POST",
      body: JSON.stringify(answers),
    }),

  librarianByMood: (mood: string) =>
    request(`/reading/${getActiveUser()}/librarian/mood`, {
      method: "POST",
      body: JSON.stringify({ mood }),
    }),

  // Sleep
  logSleep: (body: object) =>
    request(`/sleep/${getActiveUser()}/log`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updateSleepLog: (logId: string, body: object) =>
    request(`/sleep/${getActiveUser()}/log/${logId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  deleteSleepLog: (logId: string) =>
    request(`/sleep/${getActiveUser()}/log/${logId}`, { method: "DELETE" }),

  getSleepWeek: (endDate?: string) =>
    request(`/sleep/${getActiveUser()}/week${endDate ? `?end_date=${endDate}` : ""}`),

  getSleepMonth: (year?: number, month?: number) =>
    request(`/sleep/${getActiveUser()}/month${year ? `?year=${year}&month=${month}` : ""}`),

  getSleepTarget: () =>
    request(`/sleep/${getActiveUser()}/target`),

  setSleepTarget: (body: { target_hours?: number; target_bedtime?: string }) =>
    request(`/sleep/${getActiveUser()}/target`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
};
