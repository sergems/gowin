import type { Request, Response, NextFunction } from "express";
import type { AuthRequest } from "./auth";

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

// Simple in-memory fixed-window limiter (single process). Good enough for basic abuse control.
export function rateLimit(opts: { windowMs: number; max: number; key?: (req: Request) => string; message?: string }) {
  const { windowMs, max, message = "Too many requests, please try again later." } = opts;
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const id = opts.key?.(req) ?? (req as AuthRequest).userId?.toString() ?? req.ip ?? "unknown";
    const k = `${req.path}:${id}`;
    const b = buckets.get(k);
    if (!b || b.resetAt <= now) {
      buckets.set(k, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (b.count >= max) {
      res.setHeader("Retry-After", Math.ceil((b.resetAt - now) / 1000));
      res.status(429).json({ error: message });
      return;
    }
    b.count += 1;
    next();
  };
}
