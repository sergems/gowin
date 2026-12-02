import { Router } from "express";
import { db, branchesTable, usersTable, betsTable, walletsTable, transactionsTable } from "@workspace/db";
import { branchFloatAllocationsTable, cashUpSessionsTable } from "@workspace/db";
import { eq, and, gte, lte, sum, desc, or } from "drizzle-orm";
import { requireAdmin, requireAdminOrManager, requireBranchAdmin, getJwtSecret, type AuthRequest } from "../middlewares/auth";

const router = Router();

// ── GET /api/branch/floats — list floats for a given date ─────────────────────
router.get("/branch/floats", requireBranchAdmin, async (req: AuthRequest, res): Promise<void> => {
  const branchId = req.userBranchId;
  if (!branchId) { res.status(403).json({ error: "No branch assigned" }); return; }

  const dateStr = (req.query.date as string) || new Date().toISOString().slice(0, 10);

  const floats = await db
    .select({
      id: branchFloatAllocationsTable.id,
      agentId: branchFloatAllocationsTable.agentId,
      agentUsername: usersTable.username,
      agentFirstName: usersTable.firstName,
      agentLastName: usersTable.lastName,
      amount: branchFloatAllocationsTable.amount,
      currency: branchFloatAllocationsTable.currency,
      shiftDate: branchFloatAllocationsTable.shiftDate,
      shiftLabel: branchFloatAllocationsTable.shiftLabel,
      status: branchFloatAllocationsTable.status,
      notes: branchFloatAllocationsTable.notes,
      createdAt: branchFloatAllocationsTable.createdAt,
    })
    .from(branchFloatAllocationsTable)
    .leftJoin(usersTable, eq(branchFloatAllocationsTable.agentId, usersTable.id))
    .where(and(
      eq(branchFloatAllocationsTable.branchId, branchId),
      eq(branchFloatAllocationsTable.shiftDate, dateStr),
    ))
    .orderBy(desc(branchFloatAllocationsTable.createdAt));

  res.json({
    floats: floats.map(f => ({
      id: f.id,
      agentId: f.agentId,
      agentUsername: f.agentUsername ?? "",
      agentName: [f.agentFirstName, f.agentLastName].filter(Boolean).join(" ") || null,
      amount: parseFloat(f.amount as any ?? "0"),
      currency: (f.currency as any) || "USD",
      shiftDate: f.shiftDate,
      shiftLabel: f.shiftLabel,
      status: f.status,
      notes: f.notes,
      createdAt: f.createdAt,
    })),
  });
});

// ── POST /api/branch/floats — allocate float to agent ────────────────────────
router.post("/branch/floats", requireBranchAdmin, async (req: AuthRequest, res): Promise<void> => {
  const branchId = req.userBranchId;
  if (!branchId) { res.status(403).json({ error: "No branch assigned" }); return; }

  const { agentId, amount, shiftDate, shiftLabel = "Day", notes, currency } = req.body as {
    agentId: number; amount: number; shiftDate: string; shiftLabel?: string; notes?: string; currency?: string;
  };
  const allocCurrency: "USD" | "CDF" = currency === "CDF" ? "CDF" : "USD";

  if (!agentId || !amount || amount <= 0 || !shiftDate) {
    res.status(400).json({ error: "agentId, amount, and shiftDate are required" });
    return;
  }

  // Verify agent belongs to this branch
  const [agent] = await db.select().from(usersTable)
    .where(and(eq(usersTable.id, agentId), eq(usersTable.branchId, branchId), eq(usersTable.role, "agent")))
    .limit(1);
  if (!agent) { res.status(400).json({ error: "Agent not found in this branch" }); return; }

  // Check branch balance for allocation currency
  const [branch] = await db.select().from(branchesTable).where(eq(branchesTable.id, branchId)).limit(1);
  const currentUsd = parseFloat(branch?.balance as any ?? "0");
  const currentCdf = parseFloat((branch as any)?.balanceCdf ?? "0");
  const currentBalance = allocCurrency === "CDF" ? currentCdf : currentUsd;
  if (amount > currentBalance) {
    res.status(400).json({ error: `Insufficient branch ${allocCurrency} balance (${currentBalance.toFixed(2)} available)` });
    return;
  }

  // Deduct from branch balance in allocation currency
  const branchUpdate = allocCurrency === "CDF"
    ? { balanceCdf: String(currentCdf - amount) }
    : { balance: String(currentUsd - amount) };
  await db.update(branchesTable)
    .set(branchUpdate as any)
    .where(eq(branchesTable.id, branchId));

  // Check for an existing open allocation for this agent on the same shift date/currency
  const [existing] = await db.select().from(branchFloatAllocationsTable)
    .where(and(
      eq(branchFloatAllocationsTable.branchId, branchId),
      eq(branchFloatAllocationsTable.agentId, agentId),
      eq(branchFloatAllocationsTable.shiftDate, shiftDate),
      eq(branchFloatAllocationsTable.status, "open"),
      eq(branchFloatAllocationsTable.currency, allocCurrency),
    ))
    .limit(1);

  let alloc;
  if (existing) {
    // Accumulate into existing allocation — no new record needed
    const newAmount = parseFloat(existing.amount as any) + amount;
    [alloc] = await db.update(branchFloatAllocationsTable)
      .set({ amount: String(newAmount.toFixed(2)) })
      .where(eq(branchFloatAllocationsTable.id, existing.id))
      .returning();
  } else {
    // First allocation for this agent on this shift
    [alloc] = await db.insert(branchFloatAllocationsTable).values({
      branchId,
      agentId,
      allocatedBy: req.userId!,
      amount: String(amount),
      shiftDate,
      shiftLabel,
      notes: notes ?? null,
      status: "open",
      currency: allocCurrency,
    }).returning();
  }

  // Credit agent's wallet so they can place bets
  const [agentWallet] = await db.select().from(walletsTable).where(and(eq(walletsTable.userId, agentId), eq(walletsTable.currency, allocCurrency))).limit(1);
  if (agentWallet) {
    const newAgentBalance = parseFloat(agentWallet.balance) + amount;
    await db.update(walletsTable)
      .set({ balance: String(newAgentBalance.toFixed(2)) })
      .where(eq(walletsTable.id, agentWallet.id));
    await db.insert(transactionsTable).values({
      walletId: agentWallet.id,
      amount: String(amount),
      currency: allocCurrency,
      type: "credit",
      description: `Float top-up – ${shiftLabel} shift (${shiftDate})`,
    });
    if (!(alloc as any).walletId) {
      await db.update(branchFloatAllocationsTable).set({ walletId: agentWallet.id } as any).where(eq(branchFloatAllocationsTable.id, alloc.id));
      (alloc as any).walletId = agentWallet.id;
    }
  }

  res.status(201).json({ allocation: { ...alloc, amount: parseFloat(alloc.amount as any) }, accumulated: !!existing });
});

// ── GET /api/branch/floats/:id/preview — compute expected figures ─────────────
router.get("/branch/floats/:id/preview", requireBranchAdmin, async (req: AuthRequest, res): Promise<void> => {
  const branchId = req.userBranchId;
  if (!branchId) { res.status(403).json({ error: "No branch assigned" }); return; }

  const id = parseInt(req.params.id as string);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid allocation id" }); return; }
  const [alloc] = await db.select().from(branchFloatAllocationsTable)
    .where(and(eq(branchFloatAllocationsTable.id, id), eq(branchFloatAllocationsTable.branchId, branchId)))
    .limit(1);
  if (!alloc) { res.status(404).json({ error: "Allocation not found" }); return; }
  if (alloc.status === "cashed_up") { res.status(400).json({ error: "Already cashed up" }); return; }

  const openingFloat = parseFloat(alloc.amount as any);
  const allocCurrency = ((alloc as any).currency ?? "USD") as "USD" | "CDF";
  const shiftStart = alloc.createdAt;
  const now = new Date();

  // Sum all bets placed by this agent since float was allocated (via agent interface OR regular UI)
  const agentBetFilter = or(eq(betsTable.agentId, alloc.agentId), eq(betsTable.userId, alloc.agentId));
  const [betStats] = await db
    .select({ total: sum(betsTable.stake) })
    .from(betsTable)
    .where(and(agentBetFilter, eq(betsTable.currency, allocCurrency), gte(betsTable.createdAt, shiftStart), lte(betsTable.createdAt, now)));

  const totalBets = parseFloat(betStats?.total as any ?? "0") || 0;
  const expectedReturn = openingFloat - totalBets;

  res.json({ openingFloat, totalBets, expectedReturn: Math.max(0, expectedReturn), currency: allocCurrency });
});

// ── POST /api/branch/floats/:id/cashup — perform cash up ─────────────────────
router.post("/branch/floats/:id/cashup", requireBranchAdmin, async (req: AuthRequest, res): Promise<void> => {
  const branchId = req.userBranchId;
  if (!branchId) { res.status(403).json({ error: "No branch assigned" }); return; }

  const id = parseInt(req.params.id as string);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid allocation id" }); return; }
  const { cashReturned, notes } = req.body as { cashReturned: number; notes?: string };

  if (typeof cashReturned !== "number" || cashReturned < 0) {
    res.status(400).json({ error: "cashReturned must be a non-negative number" });
    return;
  }

  const [alloc] = await db.select().from(branchFloatAllocationsTable)
    .where(and(eq(branchFloatAllocationsTable.id, id), eq(branchFloatAllocationsTable.branchId, branchId)))
    .limit(1);
  if (!alloc) { res.status(404).json({ error: "Allocation not found" }); return; }
  if (alloc.status === "cashed_up") { res.status(400).json({ error: "Already cashed up" }); return; }

  const openingFloat = parseFloat(alloc.amount as any);
  const shiftStart = alloc.createdAt;
  const now = new Date();

  const allocCurrency = ((alloc as any).currency ?? "USD") as "USD" | "CDF";
  const cashUpBetFilter = or(eq(betsTable.agentId, alloc.agentId), eq(betsTable.userId, alloc.agentId));
  const [betStats] = await db
    .select({ total: sum(betsTable.stake) })
    .from(betsTable)
    .where(and(cashUpBetFilter, eq(betsTable.currency, allocCurrency), gte(betsTable.createdAt, shiftStart), lte(betsTable.createdAt, now)));

  const totalBets = parseFloat(betStats?.total as any ?? "0") || 0;
  // Expected Return = what accounting credits back to the branch (Opening Float - Cash Collected)
  const expectedReturn = Math.max(0, openingFloat - totalBets);
  // Variance = how much the agent physically handed back vs what they collected from bettors
  const variance = cashReturned - totalBets;

  // Save session
  await db.insert(cashUpSessionsTable).values({
    allocationId: id,
    branchId,
    agentId: alloc.agentId,
    performedBy: req.userId!,
    currency: allocCurrency,
    openingFloat: String(openingFloat),
    totalBets: String(totalBets),
    totalPayouts: "0",
    expectedReturn: String(expectedReturn),
    cashReturned: String(cashReturned),
    variance: String(variance),
    notes: notes ?? null,
  });

  // Mark allocation as cashed up
  await db.update(branchFloatAllocationsTable)
    .set({ status: "cashed_up" })
    .where(eq(branchFloatAllocationsTable.id, id));

  // Credit branch balance with Expected Return (Opening Float − Cash Collected)
  const [branch] = await db.select().from(branchesTable).where(eq(branchesTable.id, branchId)).limit(1);
  const currentUsd = parseFloat(branch?.balance as any ?? "0");
  const currentCdf = parseFloat((branch as any)?.balanceCdf ?? "0");
  const branchCredit = allocCurrency === "CDF"
    ? { balanceCdf: String((currentCdf + expectedReturn).toFixed(2)) }
    : { balance: String((currentUsd + expectedReturn).toFixed(2)) };
  await db.update(branchesTable)
    .set(branchCredit as any)
    .where(eq(branchesTable.id, branchId));

  // Debit agent's wallet by Expected Return (mirrors the branch credit)
  let [agentWallet] = (alloc as any).walletId
    ? await db.select().from(walletsTable).where(eq(walletsTable.id, (alloc as any).walletId)).limit(1)
    : [];
  if (!agentWallet) {
    [agentWallet] = await db.select().from(walletsTable).where(and(eq(walletsTable.userId, alloc.agentId), eq(walletsTable.currency, allocCurrency))).limit(1);
  }
  if (agentWallet && expectedReturn > 0) {
    const remaining = Math.max(0, parseFloat(agentWallet.balance) - expectedReturn);
    await db.update(walletsTable)
      .set({ balance: String(remaining.toFixed(2)) })
      .where(eq(walletsTable.id, agentWallet.id));
    await db.insert(transactionsTable).values({
      walletId: agentWallet.id,
      amount: String(expectedReturn),
      currency: (agentWallet.currency as any) || allocCurrency,
      type: "debit",
      description: `Float return – cash up (shift ${alloc.shiftDate})`,
    });
  }

  res.json({ ok: true, variance, expectedReturn, totalBets, cashReturned, currency: allocCurrency });
});

// ── GET /api/branch/cashups — history ─────────────────────────────────────────
router.get("/branch/cashups", requireBranchAdmin, async (req: AuthRequest, res): Promise<void> => {
  const branchId = req.userBranchId;
  if (!branchId) { res.status(403).json({ error: "No branch assigned" }); return; }

  const agentAlias = { id: usersTable.id, username: usersTable.username, firstName: usersTable.firstName, lastName: usersTable.lastName };
  const sessions = await db
    .select({
      id: cashUpSessionsTable.id,
      agentId: cashUpSessionsTable.agentId,
      agentUsername: usersTable.username,
      agentFirstName: usersTable.firstName,
      agentLastName: usersTable.lastName,
      currency: cashUpSessionsTable.currency,
      openingFloat: cashUpSessionsTable.openingFloat,
      totalBets: cashUpSessionsTable.totalBets,
      totalPayouts: cashUpSessionsTable.totalPayouts,
      expectedReturn: cashUpSessionsTable.expectedReturn,
      cashReturned: cashUpSessionsTable.cashReturned,
      variance: cashUpSessionsTable.variance,
      shiftDate: branchFloatAllocationsTable.shiftDate,
      shiftLabel: branchFloatAllocationsTable.shiftLabel,
      notes: cashUpSessionsTable.notes,
      createdAt: cashUpSessionsTable.createdAt,
    })
    .from(cashUpSessionsTable)
    .leftJoin(usersTable, eq(cashUpSessionsTable.agentId, usersTable.id))
    .leftJoin(branchFloatAllocationsTable, eq(cashUpSessionsTable.allocationId, branchFloatAllocationsTable.id))
    .where(eq(cashUpSessionsTable.branchId, branchId))
    .orderBy(desc(cashUpSessionsTable.createdAt))
    .limit(100);

  res.json({
    sessions: sessions.map(s => ({
      ...s,
      agentName: [s.agentFirstName, s.agentLastName].filter(Boolean).join(" ") || null,
      currency: (s.currency as any) || "USD",
      openingFloat: parseFloat(s.openingFloat as any),
      totalBets: parseFloat(s.totalBets as any),
      totalPayouts: parseFloat(s.totalPayouts as any),
      expectedReturn: parseFloat(s.expectedReturn as any),
      cashReturned: parseFloat(s.cashReturned as any),
      variance: parseFloat(s.variance as any),
    })),
  });
});

// ── GET /api/agent/float — agent sees their current open float ────────────────
router.get("/agent/float", async (req: AuthRequest, res): Promise<void> => {
  // requireAuth inline
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) { res.status(401).json({ error: "Unauthorized" }); return; }
  const jwt = await import("jsonwebtoken");
  try {
    const payload = jwt.default.verify(authHeader.slice(7), getJwtSecret()) as any;
    if (payload.role !== "agent") { res.status(403).json({ error: "Agent access required" }); return; }
    req.userId = payload.userId;
    req.userRole = payload.role;
    req.userBranchId = payload.branchId;
  } catch { res.status(401).json({ error: "Invalid token" }); return; }

  const today = new Date().toISOString().slice(0, 10);
  const [alloc] = await db.select().from(branchFloatAllocationsTable)
    .where(and(
      eq(branchFloatAllocationsTable.agentId, req.userId!),
      eq(branchFloatAllocationsTable.shiftDate, today),
      eq(branchFloatAllocationsTable.status, "open"),
    ))
    .orderBy(desc(branchFloatAllocationsTable.createdAt))
    .limit(1);

  if (!alloc) { res.json({ float: null }); return; }
  res.json({
    float: {
      id: alloc.id,
      amount: parseFloat(alloc.amount as any),
      currency: (alloc.currency as any) || "USD",
      shiftLabel: alloc.shiftLabel,
      createdAt: alloc.createdAt,
    },
  });
});

// ── GET /api/admin/branches/:id/cashup-summary ── super admin overview ────────
router.get("/admin/branches/:id/cashup-summary", requireAdminOrManager, async (req, res): Promise<void> => {
  const branchId = parseInt(req.params.id as string);
  const [branch] = await db.select().from(branchesTable).where(eq(branchesTable.id, branchId)).limit(1);
  if (!branch) { res.status(404).json({ error: "Branch not found" }); return; }

  const today = new Date().toISOString().slice(0, 10);
  const todayFloats = await db.select().from(branchFloatAllocationsTable)
    .where(and(eq(branchFloatAllocationsTable.branchId, branchId), eq(branchFloatAllocationsTable.shiftDate, today)));

  const recentSessions = await db.select({
    id: cashUpSessionsTable.id,
    variance: cashUpSessionsTable.variance,
    createdAt: cashUpSessionsTable.createdAt,
  })
  .from(cashUpSessionsTable)
  .where(eq(cashUpSessionsTable.branchId, branchId))
  .orderBy(desc(cashUpSessionsTable.createdAt))
  .limit(10);

  res.json({
    balance: parseFloat(branch.balance as any ?? "0"),
    balanceUsd: parseFloat(branch.balance as any ?? "0"),
    balanceCdf: parseFloat((branch as any).balanceCdf ?? "0"),
    todayAllocated: todayFloats.reduce((s, f) => s + parseFloat(f.amount as any), 0),
    openShifts: todayFloats.filter(f => f.status === "open").length,
    recentVariances: recentSessions.map(s => parseFloat(s.variance as any)),
  });
});

export default router;
