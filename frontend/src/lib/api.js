const API_BASE_URL = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");
const TOKEN_KEY = "turrr_jwt_token";

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

async function request(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  let data = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json();
  } else {
    data = await response.text();
  }

  if (!response.ok) {
    let detail = "Something went wrong. Please try again.";
    if (data && typeof data === "object") {
      if (typeof data.detail === "string") {
        detail = data.detail;
      } else if (Array.isArray(data.detail) && data.detail.length > 0) {
        detail = data.detail[0].msg || detail;
      }
    }
    throw new ApiError(detail, response.status, data);
  }

  return data;
}

export const api = {
  // Auth
  register: (payload) =>
    request("/auth/register", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload) =>
    request("/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  me: () => request("/auth/me"),

  // Sync status
  getSyncStatus: () => request("/sync/status"),

  // Transactions (real data only)
  listTransactions: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "" && v !== "All") {
        qs.set(k, String(v));
      }
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request(`/transactions${suffix}`);
  },
  ingestSms: (payload) =>
    request("/transactions/ingest", { method: "POST", body: JSON.stringify(payload) }),
  categorizeTransaction: (transactionId, payload) =>
    request(`/transactions/${transactionId}/categorize`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  updateTransaction: (transactionId, payload) =>
    request(`/transactions/${transactionId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteTransaction: (transactionId) =>
    request(`/transactions/${transactionId}`, { method: "DELETE" }),

  // Budget & Events
  getBudget: (month, year) => {
    const qs = month && year ? `?month=${month}&year=${year}` : "";
    return request(`/budget${qs}`);
  },
  saveBudget: (payload) =>
    request("/budget", { method: "POST", body: JSON.stringify(payload) }),
  updateBudget: (payload) =>
    request("/budget", { method: "PATCH", body: JSON.stringify(payload) }),
  getBudgetSummary: (month, year) => {
    const qs = month && year ? `?month=${month}&year=${year}` : "";
    return request(`/budget/summary${qs}`);
  },
  getBudgetEvents: () => request("/budget/events"),
  markBudgetEventSeen: (eventId) =>
    request(`/budget/events/${eventId}/seen`, { method: "PATCH" }),

  // Savings Goals
  listSavingsGoals: () => request("/savings-goals"),
  getSavingsSummary: (month, year) => {
    const qs = month && year ? `?month=${month}&year=${year}` : "";
    return request(`/savings-goals/summary${qs}`);
  },
  createSavingsGoal: (payload) =>
    request("/savings-goals", { method: "POST", body: JSON.stringify(payload) }),
  updateSavingsGoal: (goalId, payload) =>
    request(`/savings-goals/${goalId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteSavingsGoal: (goalId) =>
    request(`/savings-goals/${goalId}`, { method: "DELETE" }),

  // Notifications & Reminders
  listNotifications: (unreadOnly = false) =>
    request(`/notifications${unreadOnly ? "?unread_only=true" : ""}`),
  markNotificationRead: (notificationId) =>
    request(`/notifications/${notificationId}/read`, { method: "PATCH" }),
  markAllNotificationsRead: () =>
    request("/notifications/read-all", { method: "PATCH" }),
  getNotificationSettings: () => request("/notifications/settings"),
  updateNotificationSettings: (payload) =>
    request("/notifications/settings", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  evaluateReminders: () =>
    request("/notifications/evaluate", { method: "POST" }),

  // Legacy Alerts compatibility
  listAlerts: (unreadOnly = false) =>
    request(`/alerts${unreadOnly ? "?unread_only=true" : ""}`),
  markAlertRead: (alertId) =>
    request(`/alerts/${alertId}/read`, { method: "PATCH" }),

  // Analytics
  getMonthlyAnalytics: (months = 6) =>
    request(`/analytics/monthly?months=${months}`),
  getCategoryAnalytics: (month, year) => {
    const qs = month && year ? `?month=${month}&year=${year}` : "";
    return request(`/analytics/categories${qs}`);
  },
  getTrendAnalytics: (month, year) => {
    const qs = month && year ? `?month=${month}&year=${year}` : "";
    return request(`/analytics/trends${qs}`);
  },
  getBankChargesAnalytics: (month, year) => {
    const qs = month && year ? `?month=${month}&year=${year}` : "";
    return request(`/analytics/bank-charges${qs}`);
  },
  getRecurringExpenses: () => request("/recurring-expenses"),

  // TURRR AI Coach & Multilingual Voice
  getAiLanguages: () => request("/ai/languages"),
  aiChat: (payload) =>
    request("/ai/chat", { method: "POST", body: JSON.stringify(payload) }),
  transcribeAudio: async (blob, language = "auto") => {
    const token = getStoredToken();
    const formData = new FormData();
    const ext = blob.type?.includes("ogg")
      ? "ogg"
      : blob.type?.includes("mp4")
      ? "mp4"
      : blob.type?.includes("wav")
      ? "wav"
      : "webm";
    formData.append("file", blob, `recording.${ext}`);
    formData.append("language", language || "auto");

    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(`${API_BASE_URL}/ai/transcribe`, {
      method: "POST",
      headers,
      body: formData,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const detail =
        (data && typeof data.detail === "string" && data.detail) ||
        "Could not transcribe audio. Please try again.";
      throw new ApiError(detail, response.status, data);
    }
    return data;
  },
  speakText: async (text, language = "auto", mood = "auto") => {
    const token = getStoredToken();
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(`${API_BASE_URL}/ai/speak`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        text,
        language: language || "auto",
        mood: mood || "auto",
      }),
    });
    if (!response.ok) {
      const errData = await response.json().catch(() => null);
      const detail =
        (errData && typeof errData.detail === "string" && errData.detail) ||
        "Voice generation is temporarily unavailable.";
      throw new ApiError(detail, response.status, errData);
    }
    const blob = await response.blob();
    return {
      blob,
      provider: response.headers.get("X-Turrr-Voice-Provider") || "edge-tts",
      mood: response.headers.get("X-Turrr-Voice-Mood") || mood || "happy",
    };
  },
  listConversations: () => request("/ai/conversations"),
  getConversation: (conversationId) =>
    request(`/ai/conversations/${conversationId}`),
  deleteConversation: (conversationId) =>
    request(`/ai/conversations/${conversationId}`, { method: "DELETE" }),
  getMonthlyInsights: (month, year) => {
    const qs = month && year ? `?month=${month}&year=${year}` : "";
    return request(`/ai/monthly-insights${qs}`);
  },
};
