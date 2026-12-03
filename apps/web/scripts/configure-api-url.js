import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const configuredUrl = process.env.API_BASE_URL?.trim() ?? "";
if (configuredUrl) {
  const parsedUrl = new URL(configuredUrl);
  if (!(["http:", "https:"].includes(parsedUrl.protocol)) || parsedUrl.origin !== configuredUrl.replace(/\/$/, "")) {
    throw new Error("API_BASE_URL must be an absolute HTTP(S) origin without a path.");
  }
}

const outputPath = resolve(dirname(fileURLToPath(import.meta.url)), "../dist/service-dashboard/browser/runtime-config.js");
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `globalThis.__SERVICE_DASHBOARD_API_BASE_URL__ = ${JSON.stringify(configuredUrl.replace(/\/$/, ""))};\n`);