import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BUCKET_NAME = process.env.R2_BUCKET_NAME || "prawo-jazdy-a-media";
const SAFE_BUCKET_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;
const SAFE_MEDIA_FILENAME_RE = /^[a-f0-9]+\.(mp4|jpg)$/i;
const CONCURRENCY = Number(process.env.UPLOAD_CONCURRENCY || 6);
const MEDIA_DIR = path.resolve("local-media", "media");
const MANIFEST_PATH = path.resolve(".r2-uploaded.json");
const DRY_RUN = process.argv.includes("--dry-run");

function loadManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  } catch {
    return {};
  }
}

function saveManifest(manifest) {
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
}

function runCfUpload(objectKey, filePath, contentType) {
  return new Promise((resolve, reject) => {
    const args = [
      "r2",
      "objects",
      "put",
      objectKey,
      "--bucket-name",
      BUCKET_NAME,
      "--file",
      filePath,
      "--content-type",
      contentType,
    ];
    if (DRY_RUN) args.push("--dry-run");

    const child = spawn(process.platform === "win32" ? "cf.cmd" : "cf", args, {
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
    });

    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`cf r2 objects put ${objectKey} exited ${code}: ${stderr.trim()}`));
    });
  });
}

async function main() {
  if (!SAFE_BUCKET_RE.test(BUCKET_NAME)) {
    console.error(`Invalid R2_BUCKET_NAME: ${BUCKET_NAME}`);
    process.exit(1);
  }

  if (!fs.existsSync(MEDIA_DIR)) {
    console.error(`Missing media directory: ${MEDIA_DIR}`);
    process.exit(1);
  }

  const files = fs
    .readdirSync(MEDIA_DIR)
    .filter((f) => SAFE_MEDIA_FILENAME_RE.test(f))
    .sort();

  const manifest = loadManifest();
  const pending = files.filter((file) => {
    const stat = fs.statSync(path.join(MEDIA_DIR, file));
    return manifest[`media/${file}`] !== stat.size;
  });

  console.log(
    `Found ${files.length} media files (${pending.length} pending upload to R2 bucket "${BUCKET_NAME}"${DRY_RUN ? " [DRY RUN]" : ""}).`
  );

  if (pending.length === 0) {
    console.log("All media files are already recorded in .r2-uploaded.json.");
    return;
  }

  let completed = 0;
  let failed = 0;
  let cursor = 0;

  async function worker() {
    while (cursor < pending.length) {
      const idx = cursor++;
      const file = pending[idx];
      const objectKey = `media/${file}`;
      const filePath = path.join(MEDIA_DIR, file);
      const contentType = file.endsWith(".mp4") ? "video/mp4" : "image/jpeg";
      const size = fs.statSync(filePath).size;

      try {
        await runCfUpload(objectKey, filePath, contentType);
        if (!DRY_RUN) {
          manifest[objectKey] = size;
          if (completed % 25 === 0) saveManifest(manifest);
        }
        completed++;
        if (completed % 50 === 0 || completed === pending.length) {
          console.log(`Progress: ${completed}/${pending.length} uploaded`);
        }
      } catch (err) {
        failed++;
        console.error(`Failed ${objectKey}:`, err.message);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  if (!DRY_RUN) saveManifest(manifest);

  console.log(`Done. Uploaded: ${completed}, Failed: ${failed}`);
  if (failed > 0) process.exit(1);
}

main();
