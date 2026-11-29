import { Router } from "express";
import { db, vouchersTable, walletsTable, transactionsTable, usersTable, branchesTable } from "@workspace/db";
import { eq, desc, and, isNull, count, sql } from "drizzle-orm";
import { requireAuth, requireAdmin, requireAdminOrManager, requireBranchAdmin, type AuthRequest } from "../middlewares/auth";
import { randomBytes } from "crypto";
import { getOrCreateUserWallet, normalizeCurrency } from "../lib/wallets";

const router = Router();

const ALLOWED_VALUES = [1, 5, 10, 50, 100];

function generateVoucherCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  const bytes = randomBytes(12);
  for (let i = 0; i < 12; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

// ── POST /admin/vouchers — create batch (super admin) ────────────────────────
router.post("/admin/vouchers", requireAdminOrManager, async (req, res): Promise<void> => {
  const { value, quantity = 1 } = req.body;

  if (typeof value !== "number" || !ALLOWED_VALUES.includes(value)) {
    res.status(400).json({ error: "Value must be one of: 1, 5, 10, 50, 100" });
    return;
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    res.status(400).json({ error: "Quantity must be between 1 and 50" });
    return;
  }

  const created = [];
  for (let i = 0; i < quantity; i++) {
    let code = "";
    let attempts = 0;
    while (true) {
      code = generateVoucherCode();
      attempts++;
      if (attempts > 20) {
        res.status(500).json({ error: "Failed to generate unique code" });
        return;
      }
      const existing = await db.select().from(vouchersTable).where(eq(vouchersTable.code, code)).limit(1);
      if (existing.length === 0) break;
    }
    const [voucher] = await db.insert(vouchersTable).values({ code, value: String(value) }).returning();
    created.push(voucher);
  }

  res.status(201).json({ vouchers: created.map((v) => ({ ...v, value: parseFloat(v.value) })) });
});

// ── GET /admin/vouchers — list all (super admin) ──────────────────────────────
router.get("/admin/vouchers", requireAdminOrManager, async (req, res): Promise<void> => {
  const page = Math.max(parseInt(String(req.query.page ?? "1"), 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(String(req.query.limit ?? "50"), 10) || 50, 1), 200);
  const offset = (page - 1) * limit;

  const vouchers = await db
    .select({
      id: vouchersTable.id,
      code: vouchersTable.code,
      value: vouchersTable.value,
      isRedeemed: vouchersTable.isRedeemed,
      redeemedBy: vouchersTable.redeemedBy,
      redeemedAt: vouchersTable.redeemedAt,
      createdAt: vouchersTable.createdAt,
      branchId: vouchersTable.branchId,
      allocatedToBranch: vouchersTable.allocatedToBranch,
      allocatedToBranchAt: vouchersTable.allocatedToBranchAt,
      agentId: vouchersTable.agentId,
      soldAt: vouchersTable.soldAt,
      printedAt: vouchersTable.printedAt,
      redeemedByUsername: usersTable.username,
    })
    .from(vouchersTable)
    .leftJoin(usersTable, eq(vouchersTable.redeemedBy, usersTable.id))
    .orderBy(desc(vouchersTable.createdAt))
    .limit(limit)
    .offset(offset);
  const [{ count: total }] = await db.select({ count: count() }).from(vouchersTable);

  // Load branch names separately
  const branches = await db.select({ id: branchesTable.id, name: branchesTable.name }).from(branchesTable);
  const branchMap = Object.fromEntries(branches.map((b) => [b.id, b.name]));

  res.json({
    vouchers: vouchers.map((v) => ({
      ...v,
      value: parseFloat(v.value),
      branchName: v.branchId ? branchMap[v.branchId] ?? null : null,
    })),
    total,
    page,
    limit,
  });
});

// ── POST /admin/vouchers/allocate-to-branch ───────────────────────────────────
router.post("/admin/vouchers/allocate-to-branch", requireAdminOrManager, async (req, res): Promise<void> => {
  const { voucherIds, branchId } = req.body as { voucherIds: number[]; branchId: number };

  if (!Array.isArray(voucherIds) || voucherIds.length === 0) {
    res.status(400).json({ error: "voucherIds must be a non-empty array" });
    return;
  }
  const [branch] = await db.select().from(branchesTable).where(eq(branchesTable.id, branchId)).limit(1);
  if (!branch) { res.status(404).json({ error: "Branch not found" }); return; }

  let allocated = 0;
  for (const vid of voucherIds) {
    const [v] = await db.select().from(vouchersTable).where(eq(vouchersTable.id, vid)).limit(1);
    if (!v || v.isRedeemed || v.allocatedToBranch) continue;

    await db.update(vouchersTable).set({
      branchId,
      allocatedToBranch: true,
      allocatedToBranchAt: new Date(),
    }).where(eq(vouchersTable.id, vid));
    allocated++;
  }

  res.json({ success: true, allocated });
});

// ── POST /wallet/redeem-voucher — user redeems voucher ───────────────────────
router.post("/wallet/redeem-voucher", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (["agent", "branch_admin", "payout"].includes(req.userRole!)) {
    res.status(403).json({ error: "Staff accounts cannot redeem vouchers" });
    return;
  }
  const rawCode = req.body?.code;
  if (!rawCode || typeof rawCode !== "string") {
    res.status(400).json({ error: "Invalid voucher code" });
    return;
  }
  const code = rawCode.trim().toUpperCase();

  const [voucher] = await db.select().from(vouchersTable).where(eq(vouchersTable.code, code)).limit(1);
  if (!voucher) {
    res.status(404).json({ error: "Voucher not found" });
    return;
  }
  if (voucher.isRedeemed) {
    res.status(409).json({ error: "This voucher has already been redeemed" });
    return;
  }

  const currency = normalizeCurrency((voucher as any).currency, "USD");
  const wallet = await getOrCreateUserWallet(req.userId!, currency);

  const value = parseFloat(voucher.value);

  // Atomic claim: only one redemption can flip is_redeemed=false→true.
  const result: { newBalance?: string } = {};
  await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(vouchersTable)
      .set({ isRedeemed: true, redeemedBy: req.userId!, redeemedAt: new Date() })
      .where(and(eq(vouchersTable.id, voucher.id), eq(vouchersTable.isRedeemed, false)))
      .returning();
    if (!claimed) return;

    const [txWallet] = await tx.select().from(walletsTable).where(and(eq(walletsTable.userId, req.userId!), eq(walletsTable.currency, currency))).limit(1);
    const targetWallet = txWallet ?? wallet;
    const [updatedWallet] = await tx
      .update(walletsTable)
      .set({ balance: sql`${walletsTable.balance} + ${claimed.value}` })
      .where(eq(walletsTable.id, targetWallet.id))
      .returning();
    result.newBalance = updatedWallet.balance;
    await tx.insert(transactionsTable).values({
      walletId: targetWallet.id,
      amount: claimed.value,
      currency,
      type: "voucher_redeem",
      description: `Voucher redeemed: ${code}`,
    });
  });

  if (result.newBalance === undefined) {
    res.status(409).json({ error: "This voucher has already been redeemed" });
    return;
  }

  res.json({ success: true, amount: value, newBalance: parseFloat(result.newBalance) });
});

export default router;
