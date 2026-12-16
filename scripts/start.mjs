import { cp, access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";
nextEnv.loadEnvConfig(fileURLToPath(new URL("../", import.meta.url)), false);
const target = new URL("../.next/standalone/", import.meta.url);
try {
  await access(new URL("server.js", target));
} catch {
  throw new Error("Production output is missing. Run npm run build first.");
}
await Promise.all([
  cp(new URL("../public/", import.meta.url), new URL("public/", target), {
    recursive: true,
  }),
  cp(
    new URL("../.next/static/", import.meta.url),
    new URL(".next/static/", target),
    { recursive: true },
  ),
]);
process.env.HOSTNAME = "0.0.0.0";
process.env.NODE_ENV = "production";
await import(new URL("server.js", target).href);
