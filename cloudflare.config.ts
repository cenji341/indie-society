import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

const text = (value: string | undefined, fallback = "") => bindings.text(value ?? fallback);

// Dedicated Worker names keep staging and production isolated (bindings,
// secrets, cron, caches and logs). Staging deploys set CF_WORKER_NAME.
const workerName = (process.env.CF_WORKER_NAME ?? "indie-society").trim();
if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(workerName)) {
  throw new Error("CF_WORKER_NAME must be a lowercase Cloudflare Worker name (a-z, 0-9, hyphens).");
}

// Workers KV namespace ID for the shared vinext data cache. Staging and
// production each use their own namespace (set CF_KV_CACHE_ID per build/deploy).
// The placeholder is only used for local preview (no remote namespace touched).
const kvCacheId = (process.env.CF_KV_CACHE_ID ?? "").trim() || "local-preview-cache";

export default defineConfig({
  worker: defineWorker({
    name: workerName,
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-12-24",
    workersDev: workerName === "indie-society-staging" || process.env.CF_WORKERS_DEV === "true",
    previewUrls: false,
    observability: { enabled: true, logs: { enabled: true } },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    // Every 5 minutes, matching the previous Netlify scheduled function. The
    // scheduled handler is a no-op unless EMAIL_SCHEDULER_ENABLED=true.
    triggers: [triggers.scheduled({ schedule: "*/5 * * * *" })],
    env: {
      VINEXT_KV_CACHE: bindings.kv({ id: kvCacheId }),
      ASSETS: bindings.assets(),
      IMAGES: bindings.images(),
      PUBLIC_MEDIA: bindings.r2({ name: process.env.APP_ENV === "production" ? "indie-society-public-media" : "indie-society-media-staging" }),
      PUBLIC_MEDIA_R2_WRITES: text(process.env.PUBLIC_MEDIA_R2_WRITES, "false"),
      MEDIA_PURGE_ZONE_ID: text(process.env.MEDIA_PURGE_ZONE_ID),
      MEDIA_PURGE_API_TOKEN: bindings.secret(),
      APP_ENV: text(process.env.APP_ENV, "development"),
      NEXT_PUBLIC_SUPABASE_URL: text(process.env.NEXT_PUBLIC_SUPABASE_URL),
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: text(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
      NEXT_PUBLIC_SITE_URL: text(process.env.NEXT_PUBLIC_SITE_URL, "http://localhost:3000"),
      NEXT_PUBLIC_CONTACT_EMAIL: text(process.env.NEXT_PUBLIC_CONTACT_EMAIL),
      NEXT_PUBLIC_DISCORD_INVITE_URL: text(process.env.NEXT_PUBLIC_DISCORD_INVITE_URL),
      NEXT_PUBLIC_SOCIAL_INSTAGRAM: text(process.env.NEXT_PUBLIC_SOCIAL_INSTAGRAM),
      NEXT_PUBLIC_SOCIAL_YOUTUBE: text(process.env.NEXT_PUBLIC_SOCIAL_YOUTUBE),
      NEXT_PUBLIC_SOCIAL_VIMEO: text(process.env.NEXT_PUBLIC_SOCIAL_VIMEO),
      NEXT_PUBLIC_ANALYTICS_DISABLED: text(process.env.NEXT_PUBLIC_ANALYTICS_DISABLED),
      // Production-only Resend credentials and outbox worker controls. Staging
      // must keep EMAIL_DELIVERY_MODE=disabled and EMAIL_SCHEDULER_ENABLED=false.
      EMAIL_DELIVERY_MODE: text(process.env.EMAIL_DELIVERY_MODE, "disabled"),
      EMAIL_CATCHER_DIR: text(process.env.EMAIL_CATCHER_DIR, ".local/mail"),
      EMAIL_FROM: text(process.env.EMAIL_FROM),
      EMAIL_REPLY_TO: text(process.env.EMAIL_REPLY_TO),
      EMAIL_OUTBOX_DAILY_LIMIT: text(process.env.EMAIL_OUTBOX_DAILY_LIMIT),
      EMAIL_SCHEDULER_ENABLED: text(process.env.EMAIL_SCHEDULER_ENABLED, "false"),
      YOUTUBE_AUTOMATIC_UPLOADS_ENABLED: text(process.env.YOUTUBE_AUTOMATIC_UPLOADS_ENABLED, "false"),
      SUPABASE_SERVICE_ROLE_KEY: bindings.secret(),
      SUPABASE_SECRET_KEY: bindings.secret(),
      RESEND_API_KEY: bindings.secret(),
      CRON_SECRET: bindings.secret(),
      FEEDBACK_RATE_LIMIT_SALT: bindings.secret(),
      YOUTUBE_CLIENT_ID: bindings.secret(),
      YOUTUBE_CLIENT_SECRET: bindings.secret(),
      YOUTUBE_TOKEN_ENCRYPTION_KEY: bindings.secret(),
    },
  }),
});
