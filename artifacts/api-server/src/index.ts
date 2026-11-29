import { createServer } from "http";
import app from "./app";
import { logger } from "./lib/logger";
import { generateFixturesPdf } from "./lib/pdfGenerator";
import { refreshAllUpcomingOdds } from "./lib/oddsRefresh";
import { syncFixtureResults } from "./lib/fixtureSync";
import { autoSettleFinishedFixtures } from "./lib/autoSettle";
import { autoExpireFixtures } from "./lib/fixtureExpiry";
import { cleanupOldApiData } from "./lib/cleanupOldApiData";
import { switchDatabase } from "@workspace/db";
import { getMetaSetting, setMetaSetting, CUSTOM_DB_KEY } from "./lib/metaDb";
import { setJwtSecret } from "./middlewares/auth";
import { attachWebSocketServer } from "./lib/wsServer";
import { runFullFixtureSync } from "./routes/apiSync";
import {
  seedLotteryGames,
  ensureSouthAfricanLotteryGames,
  ensureUK49sLotteryLogos,
  ensureUK49sDrawTimes,
  ensureSouthAfricanLotteryLogos,
  ensureUKNationalLotteryGames,
  ensureRussianGoslotoGames,
  ensureTheLotterInternationalGames,
} from "./lib/lotterySeed";
import { runAllScrapers } from "./lib/scrapers/ScraperManager";
import { advanceLotteryNextDrawAt } from "./routes/lotteryScrapers";
import { generateScheduledDraws } from "./lib/lotteryDrawScheduler";

const rawPort = process.env["PORT"] ?? "8080";
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const server = createServer(app);

attachWebSocketServer(server);

server.on("error", (err) => {
  logger.error({ err }, "HTTP server error");
  process.exit(1);
});


// ── Daily fixtures PDF (8:00 and 13:00) ──────────────────────────────────────
// Tracks which slot (date + hour band) was last generated so we regenerate
// whenever the slot changes without relying on exact-minute polling.
let lastPdfSlot = "";

function getPdfSlot(): string {
  const now = new Date();
  const d = now.toISOString().slice(0, 10);
  const h = now.getHours();
  if (h >= 13) return `${d}_13`;
  if (h >= 8) return `${d}_08`;
  return ""; // before 8 AM — no generation yet
}

async function maybeGeneratePdf() {
  const slot = getPdfSlot();
  if (!slot || slot === lastPdfSlot) return;
  lastPdfSlot = slot;
  try {
    await generateFixturesPdf();
  } catch (err) {
    logger.error({ err }, "Scheduled fixtures PDF generation failed");
  }
}

// Generate once 10 s after startup (catches the current slot on first boot)
setTimeout(maybeGeneratePdf, 10_000);
// Check every minute whether the slot has changed
setInterval(maybeGeneratePdf, 60_000);

// ── Daily fixture sync at 07:00 ───────────────────────────────────────────────
// Uses a slot string (date + "07") so it fires once per day and is
// idempotent across restarts — same logic as the PDF scheduler above.
let lastDailySyncSlot = "";

function getDailySyncSlot(): string {
  const now = new Date();
  const d = now.toISOString().slice(0, 10);
  const h = now.getHours();
  if (h >= 7) return `${d}_07`;
  return "";
}

async function maybeDailySync() {
  const slot = getDailySyncSlot();
  if (!slot || slot === lastDailySyncSlot) return;
  lastDailySyncSlot = slot;
  logger.info("Daily 07:00 fixture sync starting");
  try {
    const result = await runFullFixtureSync();
    logger.info(result, "Daily 07:00 fixture sync finished");
  } catch (err) {
    logger.error({ err }, "Daily 07:00 fixture sync failed");
  }
}

// Check every minute; fires once the clock passes 07:00 each day
setInterval(maybeDailySync, 60_000);
