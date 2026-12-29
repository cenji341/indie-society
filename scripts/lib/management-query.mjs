/** Serializes management API requests and respects rate-limit responses. */
export function createManagementQuery({ url, token, fetchImpl = fetch, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), now = Date.now }) {
  let queue = Promise.resolve();
  let lastStarted = 0;
  return (sql) => {
    const operation = queue.then(async () => {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const spacing = Math.max(0, 1500 - (now() - lastStarted));
        if (spacing) await sleep(spacing);
        lastStarted = now();
        const response = await fetchImpl(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ query: sql }),
          signal: AbortSignal.timeout(60000),
        });
        const body = await response.text();
        if (response.status === 429 && attempt < 3) {
          const retryAfter = response.headers.get("retry-after");
          const seconds = retryAfter === null ? NaN : Number(retryAfter);
          const date = retryAfter === null ? NaN : Date.parse(retryAfter);
          const requested = Number.isFinite(seconds) ? seconds * 1000 : Number.isFinite(date) ? date - now() : 60000;
          const delay = Math.max(60000, requested);
          if (delay > 300000) throw new Error("SQL rate limit retry time exceeds five minutes; backup verification stopped.");
          await sleep(delay);
          continue;
        }
        if (!response.ok) throw new Error(`SQL failed (${response.status}): ${body.slice(0, 240)}`);
        try { return JSON.parse(body); } catch { return body; }
      }
      throw new Error("SQL rate limit retries exhausted.");
    });
    queue = operation.catch(() => undefined);
    return operation;
  };
}
