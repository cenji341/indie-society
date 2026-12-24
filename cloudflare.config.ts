import { bindings, defineConfig, defineWorker } from "cf/config";

const text = (value: string | undefined, fallback = "") => bindings.text(value ?? fallback);

export default defineConfig({
  worker: defineWorker({
    name: "indie-society-cf-prototype",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-24",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      APP_ENV: text(process.env.APP_ENV, "development"),
      NEXT_PUBLIC_SUPABASE_URL: text(process.env.NEXT_PUBLIC_SUPABASE_URL),
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: text(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
      NEXT_PUBLIC_SITE_URL: text(process.env.NEXT_PUBLIC_SITE_URL, "http://localhost:3000"),
      NEXT_PUBLIC_CONTACT_EMAIL: text(process.env.NEXT_PUBLIC_CONTACT_EMAIL),
      NEXT_PUBLIC_DISCORD_INVITE_URL: text(process.env.NEXT_PUBLIC_DISCORD_INVITE_URL),
      NEXT_PUBLIC_ANALYTICS_DISABLED: text(process.env.NEXT_PUBLIC_ANALYTICS_DISABLED),
      SUPABASE_SERVICE_ROLE_KEY: bindings.secret(),
      SUPABASE_SECRET_KEY: bindings.secret(),
      CRON_SECRET: bindings.secret(),
      FEEDBACK_RATE_LIMIT_SALT: bindings.secret(),
      EMAIL_DELIVERY_MODE: text(process.env.EMAIL_DELIVERY_MODE, "disabled"),
      EMAIL_CATCHER_DIR: text(process.env.EMAIL_CATCHER_DIR, ".local/mail"),
      EMAIL_FROM: text(process.env.EMAIL_FROM),
      EMAIL_OUTBOX_DAILY_LIMIT: text(process.env.EMAIL_OUTBOX_DAILY_LIMIT),
      YOUTUBE_CLIENT_ID: bindings.secret(),
      YOUTUBE_CLIENT_SECRET: bindings.secret(),
      YOUTUBE_TOKEN_ENCRYPTION_KEY: bindings.secret(),
      YOUTUBE_AUTOMATIC_UPLOADS_ENABLED: text(process.env.YOUTUBE_AUTOMATIC_UPLOADS_ENABLED, "false"),
    },
  }),
});
