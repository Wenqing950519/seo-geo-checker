// Retry classification and backoff shared by the legacy Agnes and Brave adapters.

function isRetryableStatus(status) {
  return status === 408 || status === 409 || status === 429 || status >= 500;
}

// A provider's Retry-After wins, capped at 15 seconds; otherwise exponential backoff with jitter.
function retryDelayMs(error, attempt, { baseMs, maxMs }) {
  const retryAfter = Number(error.details?.retryAfter);
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(retryAfter * 1000, 15_000);
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(baseMs * 2 ** (attempt - 1) + jitter, maxMs);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = { isRetryableStatus, retryDelayMs, sleep };
