import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { logger } from "../lib/logger";

export interface AuthRequest extends Request {
  userId?: number;
  userRole?: string;
  userBranchId?: number | null;
}

// In-memory JWT secret — seeded from env at startup, then loaded from DB via setJwtSecret().
// Use getJwtSecret() everywhere instead of reading process.env directly.
let _jwtSecret: string = process.env.JWT_SECRET ?? "";

export function setJwtSecret(secret: string): void {
  _jwtSecret = secret;
  logger.info("JWT secret updated in memory");
}

export function getJwtSecret(): string {
  return _jwtSecret;
}

export function signToken(userId: number, role: string, branchId?: number | null): string {
  if (!_jwtSecret) throw new Error("JWT secret not configured — set it in Admin → Settings");
  return jwt.sign({ userId, role, branchId: branchId ?? null }, _jwtSecret, { expiresIn: "7d" });
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const token = authHeader.slice(7);
  if (!_jwtSecret) {
    res.status(500).json({ error: "JWT secret not configured — contact administrator" });
    return;
  }

  let userId: number;
  try {
    const payload = jwt.verify(token, _jwtSecret) as { userId: number; role: string; branchId?: number | null };
    userId = payload.userId;
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }

  // Always consult the DB: a role change or disable must revoke existing tokens.
  // Correctness takes priority over caching here.
  try {
    const [user] = await db
      .select({
        id: usersTable.id,
        role: usersTable.role,
        branchId: usersTable.branchId,
        disabled: usersTable.disabled,
        disabledReason: usersTable.disabledReason,
      })
      .from(usersTable)
      .where(eq(usersTable.id, userId))
      .limit(1);

    if (!user) {
      res.status(401).json({ error: "User not found" });
      return;
    }
    if (user.disabled) {
      res.status(403).json({ error: "Account is disabled or suspended" });
      return;
    }

    req.userId = user.id;
    req.userRole = user.role;
    req.userBranchId = user.branchId ?? null;
    next();
  } catch (err) {
    logger.error({ err }, "Auth user lookup failed");
    res.status(503).json({ error: "Authentication service temporarily unavailable" });
  }
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.userRole !== "admin") {
      res.status(403).json({ error: "Admin access required" });
      return;
    }
    next();
  }).catch(() => {
    if (!res.headersSent) res.status(503).json({ error: "Authentication service temporarily unavailable" });
  });
}

export function requireBranchAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.userRole !== "branch_admin" && req.userRole !== "admin") {
      res.status(403).json({ error: "Branch admin access required" });
      return;
    }
    next();
  }).catch(() => {
    if (!res.headersSent) res.status(503).json({ error: "Authentication service temporarily unavailable" });
  });
}

export function requireAgent(req: AuthRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.userRole !== "agent") {
      res.status(403).json({ error: "Agent access required" });
      return;
    }
    next();
  }).catch(() => {
    if (!res.headersSent) res.status(503).json({ error: "Authentication service temporarily unavailable" });
  });
}

export function requireBranchOrAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.userRole !== "admin" && req.userRole !== "branch_admin" && req.userRole !== "agent") {
      res.status(403).json({ error: "Access required" });
      return;
    }
    next();
  }).catch(() => {
    if (!res.headersSent) res.status(503).json({ error: "Authentication service temporarily unavailable" });
  });
}

export function requirePayout(req: AuthRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.userRole !== "payout" && req.userRole !== "admin") {
      res.status(403).json({ error: "Payout access required" });
      return;
    }
    next();
  }).catch(() => {
    if (!res.headersSent) res.status(503).json({ error: "Authentication service temporarily unavailable" });
  });
}

export function requireAdminOrManager(req: AuthRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.userRole !== "admin" && req.userRole !== "manager") {
      res.status(403).json({ error: "Admin or manager access required" });
      return;
    }
    next();
  }).catch(() => {
    if (!res.headersSent) res.status(503).json({ error: "Authentication service temporarily unavailable" });
  });
}

export function requirePaymentClerk(req: AuthRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.userRole !== "payment_clerk" && req.userRole !== "admin") {
      res.status(403).json({ error: "Payment clerk access required" });
      return;
    }
    next();
  }).catch(() => {
    if (!res.headersSent) res.status(503).json({ error: "Authentication service temporarily unavailable" });
  });
}
