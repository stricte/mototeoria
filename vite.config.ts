import fs from "node:fs";
import path from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const MEDIA_KEY_PATTERN = /^media\/[a-f0-9]+\.(mp4|jpg)$/;

function localMediaMiddleware(): Plugin {
  const localMediaRoot = path.resolve(__dirname, "local-media");

  return {
    name: "local-media-middleware",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url) return next();
        const urlPath = req.url.split("?")[0];
        if (!urlPath.startsWith("/media/")) return next();

        if (req.method !== "GET" && req.method !== "HEAD") {
          res.statusCode = 405;
          res.setHeader("Allow", "GET, HEAD");
          res.end("Method Not Allowed");
          return;
        }

        const relKey = urlPath.slice(1);
        if (!MEDIA_KEY_PATTERN.test(relKey)) {
          res.statusCode = 404;
          res.end("Not Found");
          return;
        }

        const filePath = path.join(localMediaRoot, relKey);
        if (!fs.existsSync(filePath)) {
          res.statusCode = 404;
          res.end("Media file not found locally");
          return;
        }

        const stat = fs.statSync(filePath);
        const total = stat.size;
        const contentType = relKey.endsWith(".mp4") ? "video/mp4" : "image/jpeg";
        const rangeHeader = req.headers.range;

        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Content-Type", contentType);
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "public, max-age=3600");

        if (req.method === "HEAD") {
          res.setHeader("Content-Length", String(total));
          res.statusCode = 200;
          res.end();
          return;
        }

        const pipeFile = (stream: fs.ReadStream) => {
          stream.on("error", () => {
            if (!res.headersSent) {
              res.statusCode = 500;
            }
            res.end();
          });
          res.on("close", () => {
            stream.destroy();
          });
          stream.pipe(res);
        };

        if (rangeHeader) {
          const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
          if (!match) {
            res.statusCode = 416;
            res.setHeader("Content-Range", `bytes */${total}`);
            res.end();
            return;
          }
          const start = match[1] ? Number(match[1]) : 0;
          const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
          if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
            res.statusCode = 416;
            res.setHeader("Content-Range", `bytes */${total}`);
            res.end();
            return;
          }
          const chunkSize = end - start + 1;
          res.statusCode = 206;
          res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
          res.setHeader("Content-Length", String(chunkSize));
          pipeFile(fs.createReadStream(filePath, { start, end }));
          return;
        }

        res.statusCode = 200;
        res.setHeader("Content-Length", String(total));
        pipeFile(fs.createReadStream(filePath));
      });
    },
  };
}

export default defineConfig({
  plugins: [localMediaMiddleware(), react(), tailwindcss(), cloudflare()],
});
