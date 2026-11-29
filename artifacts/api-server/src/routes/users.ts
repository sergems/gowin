import { Router } from "express";
import bcrypt from "bcryptjs";
import { randomInt } from "crypto";
import { db, usersTable, walletsTable, referralRewardsTable, branchFloatAllocationsTable, cashUpSessionsTable, withdrawalsTable } from "@workspace/db";
import { eq, ilike, count, or, and, inArray } from "drizzle-orm";
import { requireAdmin, requireAdminOrManager, type AuthRequest } from "../middlewares/auth";
import { ListUsersQueryParams, GetUserParams } from "@workspace/api-zod";
import { sendTempPasswordEmail } from "../lib/email";
import { logger } from "../lib/logger";
import { notifyAccountBlocked, notifyAccountUnblocked } from "../lib/notifications";

const router = Router();

function formatWallet(w: any) {
  return { id: w.id, userId: w.userId, balance: parseFloat(w.balance), currency: w.currency ?? "USD", bonusBalance: parseFloat(w.bonusBalance ?? "0"), bonusRolloverRemaining: parseFloat(w.bonusRolloverRemaining ?? "0") };
}

function formatUser(u: any, wallets?: any[]) {
  const list = (wallets ?? []).map(formatWallet);
  const usd = list.find((w) => w.currency === "USD") ?? list[0];
  return {
    id: u.id,
    publicId: u.publicId ?? null,
    username: u.username,
    email: u.email,
    firstName: u.firstName ?? null,
    lastName: u.lastName ?? null,
    phoneNumber: u.phoneNumber ?? null,
    mobileOperator: u.mobileOperator ?? null,
    secondaryPhoneNumber: u.secondaryPhoneNumber ?? null,
    secondaryMobileOperator: u.secondaryMobileOperator ?? null,
    role: u.role,
    branchId: u.branchId ?? null,
    commissionRate: parseFloat(u.commissionRate ?? "0"),
    disabled: u.disabled ?? false,
    disabledReason: u.disabledReason ?? null,
    mustChangePassword: u.mustChangePassword ?? false,
    loginAttempts: u.loginAttempts ?? 0,
    createdAt: u.createdAt,
    wallet: usd ?? { id: 0, userId: u.id, balance: 0, currency: "USD" },
    wallets: list,
  };
}

function generateTempPassword(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let result = "";
  for (let i = 0; i < 10; i++) {
    result += chars[randomInt(chars.length)];
  }
  return result;
}

router.get("/users", requireAdminOrManager, async (req: AuthRequest, res): Promise<void> => {
  const qp = ListUsersQueryParams.safeParse(req.query);
  const page = qp.success ? (qp.data.page ?? 1) : 1;
  const limit = qp.success ? (qp.data.limit ?? 20) : 20;
  const search = qp.success ? qp.data.search : undefined;
  const offset = (page - 1) * limit;

  const roleFilter = typeof req.query.role === "string" && req.query.role ? req.query.role : undefined;
  const conditions = [];
  if (search) {
    conditions.push(or(
      ilike(usersTable.username, `%${search}%`),
      ilike(usersTable.email, `%${search}%`),
      ilike(usersTable.phoneNumber, `%${search}%`)
    ));
  }
  if (roleFilter && ["admin", "user", "branch_admin", "agent", "payout", "manager", "payment_clerk"].includes(roleFilter)) {
    conditions.push(eq(usersTable.role, roleFilter as any));
  }
  const where = conditions.length > 0 ? (conditions.length === 1 ? conditions[0] : and(...conditions)) : undefined;

  const [totalResult] = await db.select({ count: count() }).from(usersTable).where(where as any);
  const users = await db.select().from(usersTable).where(where as any).limit(limit).offset(offset);
  const userIds = users.map((u) => u.id);
  const walletRows = userIds.length ? await db.select().from(walletsTable).where(inArray(walletsTable.userId, userIds)) : [];
  const walletsByUser = new Map<number, any[]>();
  for (const w of walletRows) {
    const arr = walletsByUser.get(w.userId) ?? [];
    arr.push(w);
    walletsByUser.set(w.userId, arr);
  }

  res.json({
    users: users.map((u) => formatUser(u, walletsByUser.get(u.id) ?? [])),
    total: totalResult.count,
    page,
    limit,
  });
});

router.get("/users/:id", requireAdminOrManager, async (req: AuthRequest, res): Promise<void> => {
  const params = GetUserParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, params.data.id)).limit(1);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  const wallets = await db.select().from(walletsTable).where(eq(walletsTable.userId, user.id));
  res.json(formatUser(user, wallets));
});

// ── PATCH /users/:id — edit user details ─────────────────────────────────────
router.patch("/users/:id", requireAdminOrManager, async (req: AuthRequest, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid user ID" });
    return;
  }

  const { firstName, lastName, email, phoneNumber, mobileOperator, secondaryPhoneNumber, secondaryMobileOperator, username } = req.body as Record<string, string | undefined>;

  const updates: Record<string, any> = {};
  if (firstName !== undefined) updates.firstName = firstName.trim() || null;
  if (lastName !== undefined) updates.lastName = lastName.trim() || null;
  if (email !== undefined) {
    const trimmed = email.trim();
    if (!trimmed) { res.status(400).json({ error: "Email cannot be empty" }); return; }
    updates.email = trimmed;
  }
  if (phoneNumber !== undefined) updates.phoneNumber = phoneNumber.trim() || null;
  if (mobileOperator !== undefined) updates.mobileOperator = mobileOperator.trim() || null;
  if (secondaryPhoneNumber !== undefined) updates.secondaryPhoneNumber = secondaryPhoneNumber.trim() || null;
  if (secondaryMobileOperator !== undefined) updates.secondaryMobileOperator = secondaryMobileOperator.trim() || null;
  if (username !== undefined) {
    const trimmed = username.trim();
    if (!trimmed) { res.status(400).json({ error: "Username cannot be empty" }); return; }
    updates.username = trimmed;
  }

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "No valid fields to update" });
    return;
  }

  try {
    const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    res.json(formatUser(updated));
  } catch (err: any) {
    if (err.code === "23505") {
      const detail: string = err.detail ?? "";
      if (detail.includes("email")) {
        res.status(409).json({ error: "Email already in use" });
      } else if (detail.includes("username")) {
        res.status(409).json({ error: "Username already taken" });
      } else if (detail.includes("phone")) {
        res.status(409).json({ error: "Phone number already in use" });
      } else {
        res.status(409).json({ error: "Duplicate value" });
      }
    } else {
      res.status(500).json({ error: "Server error" });
    }
  }
});

// ── PATCH /users/:id/role ─────────────────────────────────────────────────────
router.patch("/users/:id/role", requireAdmin, async (req: AuthRequest, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid user ID" });
    return;
  }

  const { role } = req.body;
  if (!role || !["admin", "user", "branch_admin", "agent", "payout"].includes(role)) {
    res.status(400).json({ error: "Role must be 'admin', 'user', 'branch_admin', or 'agent'" });
    return;
  }

  if (id === req.userId && role === "user") {
    res.status(400).json({ error: "You cannot remove your own admin role" });
    return;
  }
  // Only an admin can grant the admin role; requireAdmin already enforces that.
  if (role === "admin" && req.userRole !== "admin") {
    res.status(403).json({ error: "Only an admin can grant the admin role" });
    return;
  }

  const [updated] = await db
    .update(usersTable)
    .set({ role })
    .where(eq(usersTable.id, id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  res.json(formatUser(updated));
});

// ── PATCH /users/:id/disable — block / unblock ────────────────────────────────
router.patch("/users/:id/disable", requireAdmin, async (req: AuthRequest, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid user ID" });
    return;
  }

  if (id === req.userId) {
    res.status(400).json({ error: "You cannot disable your own account" });
    return;
  }

  const { disabled } = req.body as { disabled: boolean };
  if (typeof disabled !== "boolean") {
    res.status(400).json({ error: "disabled must be a boolean" });
    return;
  }

  const updates: Record<string, any> = { disabled };
  if (disabled) {
    updates.disabledReason = "admin";
  } else {
    updates.disabledReason = null;
    updates.loginAttempts = 0;
  }

  const [updated] = await db
    .update(usersTable)
    .set(updates)
    .where(eq(usersTable.id, id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  if (disabled) {
    notifyAccountBlocked(updated.id).catch(() => {});
  } else {
    notifyAccountUnblocked(updated.id).catch(() => {});
  }

  res.json(formatUser(updated));
});

// ── POST /users/:id/reset-password — admin-initiated temp password ─────────────
router.post("/users/:id/reset-password", requireAdmin, async (req: AuthRequest, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid user ID" });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const tempPassword = generateTempPassword();
  const tempPasswordHash = await bcrypt.hash(tempPassword, 10);
  const tempPasswordExpiry = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

  await db.update(usersTable)
    .set({
      tempPasswordHash,
      tempPasswordExpiry,
      mustChangePassword: true,
    })
    .where(eq(usersTable.id, id));

  const emailSent = await sendTempPasswordEmail(user.email, user.username, tempPassword);
  logger.info({ userId: id, adminId: req.userId, emailSent }, "Admin reset user password");

  // Never expose the plaintext secret to another user's administrator session.
  if (id === req.userId) {
    res.json({
      message: "Temporary password generated.",
      tempPassword,
      expiresAt: tempPasswordExpiry.toISOString(),
      emailSent,
    });
  } else {
    res.json({
      message: "Temporary password generated and emailed to the user.",
      expiresAt: tempPasswordExpiry.toISOString(),
      emailSent,
    });
  }
});

// ── DELETE /users/:id — super-admin only (admin@gowinrdc.com) ─────────────────
router.delete("/users/:id", requireAdmin, async (req: AuthRequest, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid user ID" });
    return;
  }

  const [actor] = await db.select({ id: usersTable.id, email: usersTable.email }).from(usersTable).where(eq(usersTable.id, req.userId!)).limit(1);
  if (!actor || actor.email.toLowerCase() !== "admin@gowinrdc.com") {
    res.status(403).json({ error: "Only the primary admin account can delete users." });
    return;
  }

  if (id === req.userId) {
    res.status(400).json({ error: "You cannot delete your own account." });
    return;
  }

  const [target] = await db.select({ id: usersTable.id, username: usersTable.username, email: usersTable.email }).from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!target) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const [alloc] = await db.select({ id: branchFloatAllocationsTable.id }).from(branchFloatAllocationsTable).where(or(eq(branchFloatAllocationsTable.agentId, id), eq(branchFloatAllocationsTable.allocatedBy, id))).limit(1);
  const [cashup] = await db.select({ id: cashUpSessionsTable.id }).from(cashUpSessionsTable).where(or(eq(cashUpSessionsTable.agentId, id), eq(cashUpSessionsTable.performedBy, id))).limit(1);
  if (alloc || cashup) {
    res.status(409).json({ error: "This user has cash-up records and cannot be deleted. Remove or reassign those records first." });
    return;
  }

  try {
    await db.transaction(async (tx) => {
      await tx.delete(referralRewardsTable).where(or(eq(referralRewardsTable.referrerId, id), eq(referralRewardsTable.referredUserId, id)));
      await tx.update(withdrawalsTable).set({ clerkId: null }).where(eq(withdrawalsTable.clerkId, id));
      await tx.update(usersTable).set({ referredBy: null }).where(eq(usersTable.referredBy, id));
      await tx.delete(usersTable).where(eq(usersTable.id, id));
    });

    logger.info({ actorId: req.userId, deletedUserId: id, deletedUsername: target.username, deletedEmail: target.email }, "Super admin deleted user");
    res.json({ success: true, id });
  } catch (err: any) {
    logger.error({ err, userId: id }, "Failed to delete user");
    const msg = err?.code === "23503"
      ? "This user cannot be deleted because other records still reference it."
      : "Failed to delete user.";
    res.status(409).json({ error: msg });
  }
});

export default router;
