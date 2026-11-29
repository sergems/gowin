import { Router } from "express";
import { db, fixturesTable, betsTable, betSelectionsTable, walletsTable, transactionsTable } from "@workspace/db";
import { and, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { requireAdminOrManager, type AuthRequest } from "../middlewares/auth";
import { SettleFixtureParams, SettleFixtureBody } from "@workspace/api-zod";
import { getSelectionOutcome } from "../lib/autoSettle";
import { UP_SELECTIONS, evaluateUpCondition } from "../lib/upMarkets";

const router = Router();

router.post("/fixtures/:id/settle", requireAdminOrManager, async (req: AuthRequest, res): Promise<void> => {
  const params = SettleFixtureParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = SettleFixtureBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { scoreHome, scoreAway } = parsed.data;
  const fixtureId = params.data.id;

  const result = await db.transaction(async (tx) => {
    // Idempotent fixture update — a concurrent settle cannot rewrite the score.
    await tx
      .update(fixturesTable)
      .set({ status: "finished", scoreHome, scoreAway })
      .where(and(eq(fixturesTable.id, fixtureId), ne(fixturesTable.status, "finished")));

    // Every bet with a leg on this fixture must be re-evaluated using ALL its legs.
    const targetSelections = await tx
      .select()
      .from(betSelectionsTable)
      .where(eq(betSelectionsTable.fixtureId, fixtureId));

    const betIds = [...new Set(targetSelections.map((s) => s.betId))];
    if (betIds.length === 0) {
      return { betsSettled: 0, betsWon: 0, betsLost: 0, totalPayout: 0 };
    }

    const pendingBets = await tx
      .select()
      .from(betsTable)
      .where(and(inArray(betsTable.id, betIds), eq(betsTable.status, "pending")));

    if (pendingBets.length === 0) {
      return { betsSettled: 0, betsWon: 0, betsLost: 0, totalPayout: 0 };
    }

    const allBetSelections = await tx
      .select()
      .from(betSelectionsTable)
      .where(inArray(betSelectionsTable.betId, betIds));

    const otherFixtureIds = [...new Set(allBetSelections.map((s) => s.fixtureId))];
    const fixtures = await tx
      .select()
      .from(fixturesTable)
      .where(and(inArray(fixturesTable.id, otherFixtureIds), isNotNull(fixturesTable.scoreHome)));
    const fixtureMap = Object.fromEntries(fixtures.map((f) => [f.id, f]));

    let betsWon = 0;
    let betsLost = 0;
    let totalPayout = 0;

    for (const bet of pendingBets) {
      const selections = allBetSelections.filter((s) => s.betId === bet.id);
      let hasLoss = false;
      let hasPending = false;
      let voidOddsDivisor = 1.0;

      for (const sel of selections) {
        const fixture = fixtureMap[sel.fixtureId];

        if (UP_SELECTIONS.has(sel.selection)) {
          if (sel.upWon) continue;
          if (!fixture) {
            hasPending = true;
            continue;
          }
          if (
            fixture.scoreHome !== null &&
            fixture.scoreAway !== null &&
            evaluateUpCondition(sel.selection, fixture.scoreHome, fixture.scoreAway)
          ) {
            await tx.execute(sql`UPDATE bet_selections SET up_won = TRUE WHERE id = ${sel.id}`);
            continue;
          }
          hasLoss = true;
          break;
        }

        if (!fixture || fixture.scoreHome === null || fixture.scoreAway === null) {
          hasPending = true;
          continue;
        }
        const outcome = getSelectionOutcome(sel.selection, sel.market, fixture.scoreHome, fixture.scoreAway);
        if (outcome === false) {
          hasLoss = true;
          break;
        }
        if (outcome === null) {
          voidOddsDivisor *= parseFloat(sel.odds as string);
        }
      }

      // Other legs are not finished yet — leave the whole accumulator pending.
      if (hasPending) continue;

      const newStatus = hasLoss ? "lost" : "won";
      // Conditional claim: only the caller that flips pending→final settles it.
      const [claimed] = await tx
        .update(betsTable)
        .set({ status: newStatus as any })
        .where(and(eq(betsTable.id, bet.id), eq(betsTable.status, "pending")))
        .returning();
      if (!claimed) continue;

      if (hasLoss) {
        betsLost++;
        continue;
      }

      betsWon++;
      const storedPotentialWin = parseFloat(bet.potentialWin as any);
      const stake = parseFloat(bet.stake as any);
      const payout = voidOddsDivisor > 1.0
        ? Math.max(stake, storedPotentialWin / voidOddsDivisor)
        : storedPotentialWin;
      totalPayout += payout;
      if (!bet.branchId) {
        const betCurrency = ((bet as any).currency ?? "USD") as "USD" | "CDF";
        let [wallet] = bet.walletId
          ? await tx.select().from(walletsTable).where(eq(walletsTable.id, bet.walletId as any)).limit(1)
          : [];
        if (!wallet) {
          [wallet] = await tx
            .select()
            .from(walletsTable)
            .where(and(eq(walletsTable.userId, bet.userId), eq(walletsTable.currency, betCurrency)))
            .limit(1);
        }
        if (wallet) {
          await tx
            .update(walletsTable)
            .set({ balance: sql`${walletsTable.balance} + ${payout.toFixed(2)}` })
            .where(eq(walletsTable.id, wallet.id));
          await tx.insert(transactionsTable).values({
            walletId: wallet.id,
            amount: payout.toFixed(2),
            currency: (wallet.currency as "USD" | "CDF") ?? betCurrency,
            type: "bet_won",
            description: `Bet #${bet.id} won`,
          });
        }
      }
    }

    return { betsSettled: betsWon + betsLost, betsWon, betsLost, totalPayout };
  });

  res.json(result);
});

export default router;
