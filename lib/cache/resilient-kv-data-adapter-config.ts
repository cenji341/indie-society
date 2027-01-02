import { fileURLToPath } from "node:url";
import type { KvDataAdapterOptions } from "@vinext/cloudflare/cache/kv-data-adapter";

/**
 * Same descriptor shape as `@vinext/cloudflare`'s `kvDataAdapter()`, but the
 * runtime factory wraps the KV handler so rate-limited/failed cache
 * invalidations cannot turn an already-committed mutation into a 500.
 */
export function resilientKvDataAdapter(options?: KvDataAdapterOptions) {
  return {
    adapter: fileURLToPath(new URL("./resilient-kv-data-adapter.ts", import.meta.url)),
    options,
    capabilities: {
      buildIdentity: "response-header" as const,
      warmup: "data-cache" as const,
    },
  };
}
