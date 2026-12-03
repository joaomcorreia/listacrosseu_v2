import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const buildDirectory = path.resolve(process.argv[2] ?? ".next");
const requiredFilesPath = path.join(buildDirectory, "required-server-files.json");
const previewBackendPattern = /(?:https?:\/\/)?(?:127\.0\.0\.1|localhost):9052(?:[\/?#'"\\]|$)/i;
const textExtensions = new Set([".js", ".mjs", ".cjs", ".css", ".json", ".map"]);
const failures = [];

function normalizedText(value) {
  return value
    .replaceAll("\\/", "/")
    .replaceAll("\\u002e", ".")
    .replaceAll("\\u003a", ":");
}

async function* filesUnder(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }

  for (const entry of entries) {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      yield* filesUnder(filePath);
    } else if (entry.isFile() && textExtensions.has(path.extname(entry.name))) {
      yield filePath;
    }
  }
}

let requiredFiles;
try {
  requiredFiles = JSON.parse(await readFile(requiredFilesPath, "utf8"));
} catch {
  console.error("Production artifact validation failed: required-server-files.json is missing or invalid.");
  process.exit(1);
}

const compiledEnvironment = requiredFiles?.config?.env;
if (compiledEnvironment && Object.hasOwn(compiledEnvironment, "BACKEND_URL")) {
  failures.push("BACKEND_URL is embedded in Next.js build configuration");
}

for (const [name, value] of Object.entries(compiledEnvironment ?? {})) {
  if (typeof value === "string" && previewBackendPattern.test(normalizedText(value))) {
    failures.push(`preview backend address is embedded in build configuration (${name})`);
  }
}

const staticDirectory = path.join(buildDirectory, "static");
let staticDirectoryAvailable = false;
for await (const filePath of filesUnder(staticDirectory)) {
  staticDirectoryAvailable = true;
  const contents = normalizedText(await readFile(filePath, "utf8"));
  if (previewBackendPattern.test(contents)) {
    failures.push(`preview backend address found in ${path.relative(buildDirectory, filePath)}`);
  }
}

if (!staticDirectoryAvailable) {
  failures.push("Next.js static output is missing");
}

for (const failure of failures) {
  console.error(`Production artifact validation failed: ${failure}.`);
}

if (failures.length > 0) {
  process.exit(1);
}

console.log("Production artifact validated: runtime BACKEND_URL is not build-injected and no preview backend URL is present in public assets.");
