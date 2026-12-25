/**
 * Static environment map mirrored from config/environments.json.
 * Kept as TypeScript so Node/Playwright native TS loaders don't need JSON
 * import attributes; scripts/lib/env.mjs continues to read the JSON file.
 */
interface EnvironmentMap {
  production: {
    supabaseProjectRef: string;
    supabaseUrl: string;
    siteUrl: string;
    siteHosts: string[];
  };
  development: {
    supabaseProjectRef: string;
    supabaseUrl: string;
  };
}

export const environments: EnvironmentMap = {
  production: {
    supabaseProjectRef: "npxhpftsogmnwakgfrkz",
    supabaseUrl: "https://npxhpftsogmnwakgfrkz.supabase.co",
    siteUrl: "https://indiesociety.online",
    siteHosts: ["indiesociety.online", "www.indiesociety.online"],
  },
  development: {
    supabaseProjectRef: "uyjtemlieyigayejfjkh",
    supabaseUrl: "https://uyjtemlieyigayejfjkh.supabase.co",
  },
};

export default environments;
