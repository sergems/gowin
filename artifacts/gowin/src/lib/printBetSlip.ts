import logoUrl from "../assets/logo.png";

export interface PrintSelection {
  fixtureName?: string;
  selection: string;
  market?: string;
  odds: number | string;
  competitionName?: string;
  startTime?: string;
}

export interface PrintBetData {
  code?: string | null;
  placedAt: string | Date;
  selections: PrintSelection[];
  totalOdds: number | string;
  stake: number | string;
  potentialWin: number | string;
  status?: string;
  // USD→CDF rate snapshot from when the bet was placed; takes priority over the
  // live `exchangeRate` passed to printBetSlip so the receipt never drifts.
  exchangeRate?: number | string | null;
  branchName?: string | null;
  currency?: "USD" | "CDF" | string | null;
}

export function printBetSlip(bet: PrintBetData, currency = "USD", exchangeRate = 1) {
  const win = window.open("", "_blank", "width=360,height=680");
  if (!win) return;

  const fmtOdds = (v: number | string) => Number(v).toFixed(2);
  // Dual-wallet: amounts are stored in the bet's native currency. Legacy USD bets
  // may still be displayed in site currency (CDF) using exchange rate conversion.
  const nativeCurrency = bet.currency === "CDF" ? "CDF" : "USD";
  const rateToUse = bet.exchangeRate !== undefined && bet.exchangeRate !== null && Number(bet.exchangeRate) > 0
    ? Number(bet.exchangeRate)
    : exchangeRate;
  const validRate = Number.isFinite(rateToUse) && rateToUse > 0 ? rateToUse : 1;
  const fmtMoney = (v: number | string) => {
    const raw = Number(v);
    const displayCurrency = nativeCurrency === "CDF" ? "CDF" : (currency === "CDF" ? "CDF" : "USD");
    const displayAmount = nativeCurrency === "USD" && displayCurrency === "CDF" ? raw * validRate : raw;
    if (displayCurrency === "CDF") {
      const formatted = new Intl.NumberFormat("en-US", {
        minimumFractionDigits: 2, maximumFractionDigits: 2,
      }).format(displayAmount);
      return `CDF ${formatted}`;
    }
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency", currency: "USD",
        minimumFractionDigits: 2, maximumFractionDigits: 2,
      }).format(displayAmount);
    } catch {
      return `${displayAmount.toFixed(2)} USD`;
    }
  };
  const fmtDate = (s: string | Date) => {
    try { return new Date(s).toLocaleString(); } catch { return String(s); }
  };
  const fmtShort = (s?: string) => {
    if (!s) return "";
    try {
      const d = new Date(s);
      const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
      return `${d.getUTCDate()} ${months[d.getUTCMonth()]}`;
    } catch { return s; }
  };

  win.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8"/>
  <title>GoWin — ${bet.code || "Bet Slip"}</title>
  <style>
    @page { margin: 4mm; size: 80mm auto; }
    * { margin:0; padding:0; box-sizing:border-box; }
    body {
      font-family: 'Courier New', Courier, monospace;
      color: #000;
      background: #fff;
      width: 302px;
      font-size: 11px;
      padding: 8px 10px;
    }
    .center { text-align: center; }
    .sub { font-size: 9px; color: #555; margin-top: 1px; }
    .divider { border: none; border-top: 1px dashed #999; margin: 6px 0; }
    .divider-solid { border: none; border-top: 1px solid #000; margin: 6px 0; }
    .label { font-size: 9px; color: #777; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 2px; }
    .code-box { text-align: center; border: 1px dashed #000; border-radius: 3px; padding: 5px 8px; margin: 5px 0; }
    .code-box .code { font-size: 18px; font-weight: bold; letter-spacing: 5px; }
    .sel { margin-bottom: 6px; }
    .sel-pick { font-weight: bold; font-size: 11px; }
    .sel-fixture { font-size: 10px; color: #333; }
    .sel-meta { font-size: 9px; color: #666; }
    .row { display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 3px; }
    .row.bold { font-weight: bold; }
    .row.total { font-size: 13px; font-weight: bold; border-top: 1px solid #000; padding-top: 4px; margin-top: 4px; }
    .footer { font-size: 8px; color: #999; text-align: center; margin-top: 8px; }
    @media print {
      @page { margin: 4mm; size: 80mm auto; }
      body { width: 100%; }
    }
  </style>
</head>
<body>
  <div class="center">
    <img src="${logoUrl}" style="height:48px;max-width:180px;object-fit:contain;display:block;margin:0 auto 2px" alt="GoWin"/>
    <div class="sub">Sports Betting — Official Receipt</div>
  </div>
  <hr class="divider-solid" style="margin-top:8px"/>

  ${bet.code ? `
  <div class="label center">Bet Code</div>
  <div class="code-box"><div class="code">${bet.code}</div></div>
  ` : ""}

  <div class="row"><span class="label">Date</span><span>${fmtDate(bet.placedAt)}</span></div>
  ${bet.status ? `<div class="row"><span class="label">Status</span><span style="font-weight:bold;text-transform:uppercase">${bet.status}</span></div>` : ""}
  ${bet.branchName ? `<div class="row"><span class="label">Branch</span><span style="font-weight:bold">${bet.branchName}</span></div>` : ""}

  <hr class="divider"/>

  <div class="label">Selections (${bet.selections.length})</div>
  <div style="margin-top:4px">
  ${bet.selections.map((s, i) => `
    <div class="sel">
      <div style="display:flex;justify-content:space-between;align-items:baseline">
        <span class="sel-pick">${i + 1}. ${s.selection}</span>
        <span style="font-weight:bold">${fmtOdds(s.odds)}</span>
      </div>
      <div class="sel-fixture">${s.fixtureName || ""}</div>
      <div class="sel-meta">${[s.market, s.competitionName, fmtShort(s.startTime)].filter(Boolean).join(" · ")}</div>
    </div>
  `).join('<hr class="divider"/>')}
  </div>

  <hr class="divider-solid"/>

  <div class="row bold"><span>Total Odds</span><span>${fmtOdds(bet.totalOdds)}</span></div>
  <div class="row"><span>Stake</span><span>${fmtMoney(bet.stake)}</span></div>
  <div class="row total"><span>Potential Win</span><span>${fmtMoney(bet.potentialWin)}</span></div>

  <hr class="divider" style="margin-top:8px"/>
  <div class="footer">
    Please gamble responsibly. 18+ only.<br/>
    GoWin
  </div>

  <script>window.onload = function(){ window.print(); };<\/script>
</body>
</html>`);
  win.document.close();
}

export interface PrintLotteryTicketData {
  id: number;
  code?: string | null;
  placedAt: string | Date;
  status: string;
  gameName: string;
  gameEmoji?: string;
  gameColor?: string;
  numbers: number[];
  bonusNumbers: number[];
  drawDate?: string | null;
  stake: number;
  odds?: string | null;
  potentialWin?: number | null;
  prizeAmount?: number | null;
  branchName?: string | null;
}

export function printLotteryTicket(ticket: PrintLotteryTicketData, currency = "USD", exchangeRate = 1) {
  const win = window.open("", "_blank", "width=360,height=680");
  if (!win) return;

  const validRate = Number.isFinite(exchangeRate) && exchangeRate > 0 ? exchangeRate : 1;
  const fmtMoney = (v: number) => {
    const displayAmount = currency === "CDF" ? v * validRate : v;
    if (currency === "CDF") {
      return `CDF ${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(displayAmount)}`;
    }
    try {
      return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(displayAmount);
    } catch {
      return `${displayAmount.toFixed(2)} ${currency}`;
    }
  };
  const fmtDate = (s: string | Date) => { try { return new Date(s).toLocaleString(); } catch { return String(s); } };

  const renderBall = (n: number, color: string, isBonus = false) => {
    const bg = isBonus ? "rgba(245,158,11,0.18)" : "#e5e5e5";
    const fg = isBonus ? "#f59e0b" : "#333";
    const border = isBonus ? "2px solid rgba(245,158,11,0.55)" : "none";
    return `<span style="display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:${bg};color:${fg};font-weight:bold;font-size:11px;margin:2px;border:${border}">${n}</span>`;
  };

  const yourNumbers = ticket.numbers.map((n) => renderBall(n, ticket.gameColor ?? "#8b5cf6")).join("");
  const yourBonus = ticket.bonusNumbers.map((n) => renderBall(n, "#f59e0b", true)).join("");
  const bonusSep = ticket.bonusNumbers.length > 0
    ? `<span style="font-size:12px;color:#999;margin:0 2px;">+</span>${yourBonus}` : "";

  const payoutLine = ticket.status === "won" && ticket.prizeAmount != null
    ? `<div style="display:flex;justify-content:space-between;font-size:14px;font-weight:bold;border-top:1px solid #000;padding-top:4px;margin-top:4px"><span>Prize Won</span><span>${fmtMoney(ticket.prizeAmount)}</span></div>`
    : ticket.potentialWin != null
    ? `<div style="display:flex;justify-content:space-between;font-size:14px;font-weight:bold;border-top:1px solid #000;padding-top:4px;margin-top:4px"><span>Potential Win</span><span>${fmtMoney(ticket.potentialWin)}</span></div>`
    : "";

  win.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8"/>
  <title>GoWin — Lottery #${ticket.id}</title>
  <style>
    @page { margin: 4mm; size: 80mm auto; }
    * { margin:0; padding:0; box-sizing:border-box; }
    body { font-family:'Courier New',Courier,monospace; color:#000; background:#fff; width:302px; font-size:11px; padding:8px 10px; }
    .center { text-align:center; }
    .row { display:flex; justify-content:space-between; font-size:11px; margin-bottom:3px; }
    @media print { @page { margin:4mm; size:80mm auto; } body { width:100%; } }
  </style>
</head>
<body>
  <div class="center">
    <img src="${logoUrl}" style="height:48px;max-width:180px;object-fit:contain;display:block;margin:0 auto 2px" alt="GoWin"/>
    <div style="font-size:9px;color:#555;margin-top:1px">Lottery — Official Receipt</div>
  </div>
  <hr style="border:none;border-top:1px solid #000;margin:8px 0"/>

  ${ticket.code ? `
  <div style="font-size:9px;color:#777;text-transform:uppercase;letter-spacing:.5px;text-align:center;margin-bottom:2px">Ticket Code</div>
  <div style="text-align:center;border:1px dashed #000;border-radius:3px;padding:5px 8px;margin:5px 0">
    <div style="font-size:18px;font-weight:bold;letter-spacing:5px">${ticket.code}</div>
  </div>
  ` : ""}

  <div class="row"><span style="font-size:9px;color:#777;text-transform:uppercase">Date</span><span>${fmtDate(ticket.placedAt)}</span></div>
  <div class="row"><span style="font-size:9px;color:#777;text-transform:uppercase">Status</span><span style="font-weight:bold;text-transform:uppercase">${ticket.status}</span></div>
  ${ticket.branchName ? `<div class="row"><span style="font-size:9px;color:#777;text-transform:uppercase">Branch</span><span style="font-weight:bold">${ticket.branchName}</span></div>` : ""}

  <hr style="border:none;border-top:1px dashed #999;margin:6px 0"/>

  <div style="font-size:9px;color:#777;text-transform:uppercase;letter-spacing:.5px;margin-bottom:2px">Game</div>
  <div style="font-weight:bold;margin-bottom:4px">${ticket.gameEmoji ? ticket.gameEmoji + " " : ""}${ticket.gameName}</div>

  <hr style="border:none;border-top:1px dashed #999;margin:6px 0"/>

  <div style="font-size:9px;color:#777;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Your Numbers</div>
  <div style="display:flex;flex-wrap:wrap;align-items:center">${yourNumbers}${bonusSep}</div>

  ${ticket.drawDate ? `<div style="font-size:9px;color:#777;margin-top:4px">Draw: ${fmtDate(ticket.drawDate)}</div>` : ""}

  <hr style="border:none;border-top:1px solid #000;margin:6px 0"/>

  <div class="row"><span>Stake</span><span>${fmtMoney(ticket.stake)}</span></div>
  ${ticket.odds ? `<div class="row"><span>Odds</span><span>${ticket.odds}</span></div>` : ""}
  ${payoutLine}

  <hr style="border:none;border-top:1px dashed #999;margin:8px 0"/>
  <div style="font-size:8px;color:#999;text-align:center;margin-top:8px">
    Please gamble responsibly. 18+ only.<br/>GoWin
  </div>

  <script>window.onload = function(){ window.print(); };<\/script>
</body>
</html>`);
  win.document.close();
}

export function historyBetToPrintData(bet: any): PrintBetData {
  return {
    code: bet.code ?? null,
    placedAt: bet.createdAt,
    status: bet.status,
    totalOdds: bet.totalOdds,
    stake: bet.stake,
    potentialWin: bet.potentialWin,
    exchangeRate: bet.exchangeRate ?? null,
    branchName: bet.branchName ?? null,
    currency: bet.currency ?? "USD",
    selections: (bet.selections || []).map((sel: any) => ({
      fixtureName: sel.fixture
        ? `${sel.fixture.homeTeam?.name ?? "?"} vs ${sel.fixture.awayTeam?.name ?? "?"}`
        : "Unknown Fixture",
      selection: sel.selection,
      market: sel.market?.replace(/_/g, " "),
      odds: sel.odds,
      competitionName: sel.fixture?.league?.name,
      startTime: sel.fixture?.startTime,
    })),
  };
}
