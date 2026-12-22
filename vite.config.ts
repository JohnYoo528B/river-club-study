import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  server: { host: "127.0.0.1" },
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: { name: "rsc" },
      inspectorPort: false,
      configPath: "./wrangler.jsonc"
    })
  ]
});
