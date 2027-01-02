import createKvDataCacheAdapter from "@vinext/cloudflare/cache/kv-data-adapter.runtime";
import { createResilientKvHandler, type KvDataCacheHandlerLike } from "./resilient-kv-handler";

/** Runtime factory referenced by the vinext cache.data adapter descriptor. */
export default function createResilientKvDataCacheAdapter({
  env,
  options,
}: {
  env?: Record<string, unknown>;
  options?: Record<string, unknown>;
}): KvDataCacheHandlerLike {
  const base = createKvDataCacheAdapter({ env, options }) as unknown as KvDataCacheHandlerLike;
  return createResilientKvHandler(base);
}
