import test from "node:test";
import assert from "node:assert/strict";

import {
  errorFromResponse,
  isProviderKeyAuthError,
  normalizeErrorResponseBody,
} from "../src/lib/errors.js";

test("400 missing BYOK displays the FastAPI detail message", () => {
  const body = normalizeErrorResponseBody({
    detail: "Add your Gemini API key in Settings to start chatting.",
  });
  const error = errorFromResponse(400, body);
  assert.equal(error.message, "Add your Gemini API key in Settings to start chatting.");
  assert.equal(error.status, 400);
});

test("401 provider-key error stays distinct from OTP session expiry", () => {
  const providerBody = normalizeErrorResponseBody({
    detail: {
      code: "PROVIDER_KEY_INVALID",
      message: "Gemini API key invalid or unauthorized. Check your key in Settings and try again.",
    },
  });
  const providerError = errorFromResponse(401, providerBody);
  assert.equal(providerError.code, "PROVIDER_KEY_INVALID");
  assert.equal(isProviderKeyAuthError(401, providerBody), true);
  assert.equal(isProviderKeyAuthError(401, normalizeErrorResponseBody({ detail: "Invalid or expired access token" })), false);
  assert.match(providerError.message, /Gemini API key invalid/);
  assert.doesNotMatch(providerError.message, /session expired/i);

  const sessionError = errorFromResponse(401, {
    code: "UNAUTHORIZED",
    message: "Your session expired. Please sign in again.",
  });
  assert.equal(sessionError.code, "UNAUTHORIZED");
  assert.match(sessionError.message, /session expired/i);
});

test("429 quota response displays the backend detail message", () => {
  const body = normalizeErrorResponseBody({
    detail: "Gemini is temporarily rate-limiting this key or its quota is exhausted.",
  });
  const error = errorFromResponse(429, body);
  assert.equal(error.status, 429);
  assert.match(error.message, /quota is exhausted/);
  assert.equal(error.retryable, true);
});

test("503 timeout/upstream response displays the backend detail message", () => {
  const body = normalizeErrorResponseBody({
    detail: "Gemini took too long to respond. Please try again.",
  });
  const error = errorFromResponse(503, body);
  assert.equal(error.status, 503);
  assert.match(error.message, /too long to respond/);
  assert.equal(error.retryable, true);
});
