import { pgTable, serial, integer, numeric, timestamp, text, pgEnum, boolean, varchar, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const transactionTypeEnum = pgEnum("transaction_type", [
  "credit",
  "debit",
  "bet_placed",
  "bet_won",
  "bet_refund",
  "voucher_redeem",
  "bonus_credit",
  "bonus_debit",
  "cash_out",
  "deposit_failed",
]);

export const walletsTable = pgTable("wallets", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  balance: numeric("balance", { precision: 15, scale: 2 }).notNull().default("0.00"),
  currency: varchar("currency", { length: 3 }).notNull().default("USD"),
  bonusBalance: numeric("bonus_balance", { precision: 15, scale: 2 }).notNull().default("0.00"),
  bonusRolloverRemaining: numeric("bonus_rollover_remaining", { precision: 15, scale: 2 }).notNull().default("0.00"),
}, (t) => [
  uniqueIndex("wallets_user_currency_unique").on(t.userId, t.currency),
]);

export const transactionsTable = pgTable("transactions", {
  id: serial("id").primaryKey(),
  walletId: integer("wallet_id").notNull().references(() => walletsTable.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 15, scale: 2 }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull().default("USD"),
  type: transactionTypeEnum("type").notNull(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const vouchersTable = pgTable("vouchers", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  value: numeric("value", { precision: 10, scale: 2 }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull().default("USD"),
  isRedeemed: boolean("is_redeemed").notNull().default(false),
  redeemedBy: integer("redeemed_by").references(() => usersTable.id, { onDelete: "set null" }),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  branchId: integer("branch_id"),
  allocatedToBranch: boolean("allocated_to_branch").notNull().default(false),
  allocatedToBranchAt: timestamp("allocated_to_branch_at", { withTimezone: true }),
  agentId: integer("agent_id").references(() => usersTable.id, { onDelete: "set null" }),
  soldAt: timestamp("sold_at", { withTimezone: true }),
  printedAt: timestamp("printed_at", { withTimezone: true }),
});

export const insertVoucherSchema = createInsertSchema(vouchersTable).omit({ id: true, createdAt: true });
export type InsertVoucher = z.infer<typeof insertVoucherSchema>;
export type Voucher = typeof vouchersTable.$inferSelect;

export const insertWalletSchema = createInsertSchema(walletsTable).omit({ id: true });
export type InsertWallet = z.infer<typeof insertWalletSchema>;
export type Wallet = typeof walletsTable.$inferSelect;

export const insertTransactionSchema = createInsertSchema(transactionsTable).omit({ id: true, createdAt: true });
export type InsertTransaction = z.infer<typeof insertTransactionSchema>;
export type Transaction = typeof transactionsTable.$inferSelect;
