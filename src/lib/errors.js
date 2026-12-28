export class ApiError extends Error {
  constructor(message, { code = "UNKNOWN", status = 0, retryable = false, details } = {}) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.details = details;
  }
}

export function toApiError(error) {
  if (error instanceof ApiError) return error;
  if (error?.code === "AUTH_REQUIRED") return new ApiError(error.message, { code: "AUTH_REQUIRED", status: 401 });
  if (error?.name === "AbortError") return new ApiError("Generation stopped.", { code: "ABORTED" });
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return new ApiError("Internet connection lost. Check your network and retry.", { code: "OFFLINE", retryable: true });
  }
  return new ApiError(error?.message || "Something went wrong. Please try again.", { code: "NETWORK", retryable: true });
}

export function normalizeErrorResponseBody(body = {}) {
  const detail = body?.detail;
  if (detail && typeof detail === "object" && !Array.isArray(detail)) {
    return { ...body, ...detail };
  }
  if (typeof detail === "string" && !body.message) {
    return { ...body, message: detail };
  }
  return body;
}

export function isProviderKeyAuthError(status, body = {}) {
  return status === 401 && body.code === "PROVIDER_KEY_INVALID";
}

export function errorFromResponse(status, body = {}) {
  const code = body.code || (status === 401 ? "UNAUTHORIZED" : status === 403 ? "FORBIDDEN" : status === 429 ? "RATE_LIMITED" : status >= 500 ? "SERVER_ERROR" : "REQUEST_FAILED");
  const defaults = {
    UNAUTHORIZED: "Your session is missing or expired. Sign in again.",
    FORBIDDEN: "You do not have permission to access this conversation.",
    RATE_LIMITED: "Too many requests. Please wait a moment and retry.",
    SERVER_ERROR: "SATYAM's server had a problem. Please retry shortly.",
    REQUEST_FAILED: "The request could not be completed."
  };
  return new ApiError(body.message || defaults[code] || defaults.REQUEST_FAILED, {
    code, status, retryable: status === 429 || status >= 500, details: body.details
  });
}
