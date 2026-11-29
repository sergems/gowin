import express, { type Express, type Request, type Response, type NextFunction } from "express";
import compression from "compression";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { join, dirname } from "path";
import { mkdirSync, existsSync } from "fs";
import { fileURLToPath } from "url";

const SLIDES_DIR = join(process.cwd(), "uploads", "slides");
if (!existsSync(SLIDES_DIR)) mkdirSync(SLIDES_DIR, { recursive: true });

const app: Express = express();
app.disable("x-powered-by");

// Gzip JSON and static assets (the SPA bundle is ~1.4 MB uncompressed).
// Must be registered before the routes/static middleware it should compress.
app.use(compression());

app.use("/slides-images", express.static(SLIDES_DIR));

// Serve gowin public assets (APK, store badges, etc.) from the API server so they
// are accessible in both dev (port 8080) and production (API serves the whole app).
// Resolve from the compiled file location (dist/index.mjs → ../../.. = workspace root)
// so this works regardless of process.cwd() in any environment.
const __filename = fileURLToPath(import.meta.url);
const __dir = dirname(__filename);
const gowinPublic = join(__dir, "../../../artifacts/gowin/public");
if (existsSync(gowinPublic)) {
  app.use(express.static(gowinPublic));
}

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

// CORS: explicit allowlist only. With no CORS_ORIGINS configured, cross-origin
// requests get no headers (same-origin behaviour) — never a wildcard.
const allowedOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
  }),
);

// Lightweight in-memory IP+route limiter (express-rate-limit is not a dependency).
const rateWindows = new Map<string, { count: number; resetAt: number }>();
function ipRateLimit(max: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const entry = rateWindows.get(key);
    if (!entry || entry.resetAt <= now) {
      rateWindows.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (entry.count >= max) {
      res.status(429).json({ error: "Too many requests. Please try again later." });
      return;
    }
    entry.count++;
    next();
  };
}

app.use("/api/auth/login", ipRateLimit(10, 60_000));
app.use("/api/auth/forgot-password", ipRateLimit(10, 60_000));
app.use("/api/auth/reset-password", ipRateLimit(10, 60_000));
app.use("/api/kelpay/deposits", ipRateLimit(5, 60_000));

// Slides are uploaded as base64 data URLs and need a larger body limit than the API default.
app.use("/api/admin/slides", express.json({ limit: "20mb" }));
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));

app.use("/api", router);

// Unmatched API routes must return JSON 404, never the SPA's index.html.
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// In production (Docker), serve the built frontend and handle SPA routing
if (process.env.NODE_ENV === "production") {
  const frontendDist = join(process.cwd(), "artifacts/gowin/dist/public");
  if (existsSync(frontendDist)) {
    // Hashed build assets can be cached aggressively.
    app.use("/assets", express.static(join(frontendDist, "assets"), {
      maxAge: "365d",
      immutable: true,
    }));
    // Other static files (icons, manifest, etc.) - short cache, no index.html auto-serve.
    app.use(express.static(frontendDist, {
      maxAge: "1h",
      index: false,
    }));
    app.get("/{*path}", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.sendFile(join(frontendDist, "index.html"));
    });
  }
}

export default app;
