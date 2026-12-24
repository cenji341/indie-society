import { describe, expect, it } from "vitest";
import {
  DEV_SUPABASE_PROJECT_REF,
  DEV_SUPABASE_URL,
  PRODUCTION_SUPABASE_PROJECT_REF,
  PRODUCTION_SUPABASE_URL,
  environmentProblems,
  resolveAppEnvironment,
} from "@/lib/config/environment";

const prodEnv = {
  APP_ENV: "production",
  NEXT_PUBLIC_SUPABASE_URL: PRODUCTION_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  NEXT_PUBLIC_SITE_URL: "https://indiesociety.online",
  SUPABASE_PROJECT_REF: PRODUCTION_SUPABASE_PROJECT_REF,
};

const devEnv = {
  APP_ENV: "development",
  NEXT_PUBLIC_SUPABASE_URL: DEV_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
  SUPABASE_PROJECT_REF: DEV_SUPABASE_PROJECT_REF,
  EMAIL_DELIVERY_MODE: "file",
};

describe("environment identification and safety guards", () => {
  it("resolves explicit, Netlify, and NODE_ENV environments", () => {
    expect(resolveAppEnvironment({ APP_ENV: "staging" })).toBe("staging");
    expect(resolveAppEnvironment({ NETLIFY: "true", CONTEXT: "production" })).toBe("production");
    expect(resolveAppEnvironment({ NETLIFY: "true", CONTEXT: "deploy-preview" })).toBe("staging");
    expect(resolveAppEnvironment({ NODE_ENV: "test" })).toBe("test");
    expect(resolveAppEnvironment({ NODE_ENV: "development" })).toBe("development");
    expect(() => resolveAppEnvironment({ APP_ENV: "prod" })).toThrow(/Invalid APP_ENV/);
  });

  it("accepts a consistent isolated development configuration", () => {
    expect(environmentProblems(devEnv)).toEqual([]);
    for (const appEnv of ["development", "test", "staging"]) {
      expect(environmentProblems({ ...devEnv, APP_ENV: appEnv })).toEqual([]);
    }
  });

  it("accepts the real production configuration", () => {
    expect(environmentProblems(prodEnv)).toEqual([]);
  });

  it("refuses production Supabase credentials in development, test, or staging", () => {
    for (const appEnv of ["development", "test", "staging"]) {
      const problems = environmentProblems({
        ...devEnv,
        APP_ENV: appEnv,
        NEXT_PUBLIC_SUPABASE_URL: PRODUCTION_SUPABASE_URL,
        SUPABASE_PROJECT_REF: PRODUCTION_SUPABASE_PROJECT_REF,
      });
      expect(problems.join("\n")).toMatch(/production Supabase project/);
    }
  });

  it("refuses production site URLs and Resend keys outside production", () => {
    const problems = environmentProblems({
      ...devEnv,
      NEXT_PUBLIC_SITE_URL: "https://indiesociety.online",
      RESEND_API_KEY: "re_test_key",
    });
    expect(problems.join("\n")).toMatch(/production site URL/);
    expect(problems.join("\n")).toMatch(/RESEND_API_KEY/);
  });

  it("refuses dev credentials or local email sink in production", () => {
    const problems = environmentProblems({
      ...prodEnv,
      NEXT_PUBLIC_SUPABASE_URL: DEV_SUPABASE_URL,
      SUPABASE_PROJECT_REF: DEV_SUPABASE_PROJECT_REF,
      EMAIL_DELIVERY_MODE: "file",
    });
    expect(problems.join("\n")).toMatch(/non-production Supabase project/);
    expect(problems.join("\n")).toMatch(/EMAIL_DELIVERY_MODE=file/);
  });

  it("refuses unknown hosted Supabase projects and mismatched refs", () => {
    const problems = environmentProblems({
      ...devEnv,
      NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
      SUPABASE_PROJECT_REF: DEV_SUPABASE_PROJECT_REF,
    });
    expect(problems.join("\n")).toMatch(/does not match/);
    expect(problems.join("\n")).toMatch(/neither the designated isolated dev project/);
  });

  it("treats Netlify preview contexts as staging and blocks production credentials there", () => {
    const env = {
      NETLIFY: "true",
      CONTEXT: "deploy-preview",
      NEXT_PUBLIC_SUPABASE_URL: PRODUCTION_SUPABASE_URL,
      NEXT_PUBLIC_SITE_URL: "https://deploy-preview-1--indie-society.netlify.app",
      RESEND_API_KEY: "re_prod",
    };
    expect(resolveAppEnvironment(env)).toBe("staging");
    const problems = environmentProblems(env);
    expect(problems.join("\n")).toMatch(/production Supabase project/);
    expect(problems.join("\n")).toMatch(/RESEND_API_KEY/);
  });
});
