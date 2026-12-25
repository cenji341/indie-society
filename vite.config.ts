import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";
import { kvDataAdapter } from "@vinext/cloudflare/cache/kv-data-adapter";
import { imagesOptimizer } from "@vinext/cloudflare/images/images-optimizer";

export default defineConfig({
  plugins: [
    vinext({
      // Shared data cache across Worker isolates/versions backed by Workers KV
      // so public catalogue cache tags invalidate across instances. (R2/DO
      // Response Store would tighten propagation to immediate; R2 activation
      // requires owner approval, so KV is the no-purchase baseline.)
      cache: { data: kvDataAdapter() },
      // next/image optimizer for same-origin/static images. Public Supabase
      // images are additionally served via /media through the Images binding
      // (see worker/media.ts) with responsive srcset.
      images: { optimizer: imagesOptimizer() },
    }),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
