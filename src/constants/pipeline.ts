/** Leaves room inside Netlify's 60s streaming limit. */
export const RUN_TIME_LIMIT_MS = 50_000;
/** Half the run limit, so one hung request still leaves time for a retry. */
export const REQUEST_TIMEOUT_MS = 25_000;
/** With less time than this left, a request would probably be cut off, so it isn't sent. */
export const MIN_REQUEST_TIME_MS = 3_000;

export const FIRST_ATTEMPT = 1;
/** One extract, then up to two repairs. */
export const MAX_ATTEMPTS = 3;
/** Waits before resending after a provider error. The length is the retry limit for each attempt. */
export const RETRY_DELAYS_MS = [1_000, 2_000];
