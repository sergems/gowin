---
name: Kelpay Integration
description: Architecture decisions and key gotchas for the Kelpay (KECCEL Payment Gateway) mobile money integration
---

# Kelpay mobile money integration

GoWin RDC uses **Kelpay** (KECCEL Payment Gateway) for mobile-money deposits (payin) and
withdrawals (payout) in CDF and USD. PawaPay was removed in `migrations/v6-kelpay.sql`.

## Flow

### Deposits
1. User picks currency + payment account (phone) and POSTs `/api/kelpay/deposits`.
2. Server generates a UUID `depositId`, stores it in `kelpay_deposits`, calls Kelpay
   `POST /payment.asp` with `reference = depositId` and the callback URL.
3. Frontend navigates to `/wallet/deposit/:depositId`, which polls
   `/api/kelpay/deposits/:depositId` every 4 s.
4. Kelpay pushes the final result to `/api/kelpay/callback`; the server must reply plain `OK`.
5. Wallet is credited exactly once (`wallet_credited` guard), in both the callback and the
   polling path; referral rewards and notifications fire after credit.

### Withdrawals
`pending → approved → clerk authorises → processing` (Kelpay payout sent) `→ completed / failed`.
A failed payout refunds the wallet once. The same callback handles payout results.

## Kelpay API (v1)

- Base URL: `https://pay.keccel.com/kelpay/v1` (override via `kelpay_base_url`).
- Auth: `Authorization: Bearer <merchant token>`, `Content-Type: application/json`.
- Payin: `POST /payment.asp` — `merchantcode`, `mobilenumber`, `reference`, `amount`,
  `currency`, `description`, `callbackurl`.
- Payout: `POST /payout.asp` — `merchantcode`, `reference`, `accounttype: "mobile"`,
  `account`, `amount`, `currency`, `description`, optional `callbackurl`.
- Status: `POST /checktransaction.asp` — `merchantcode`, `transactionid`.
  **Kelpay allows at most 3 CheckTransaction calls per transaction** — tracked in
  `status_check_count` on both deposits and withdrawals.
- Balance: `GET /getbalance.asp?merchantcode=...&currency=...`.
- Result codes: `code 0` = success, `code 1` = failure; `transactionstatus SUCCESS/FAILED`.
  Callback payload contains `code`, `description`, `reference`, `transactionid`.

Kelpay detects the operator from the phone number — no operator code is sent to the API.
`KELPAY_OPERATORS` (Orange, M-Pesa, Airtel, AfriMoney) is display-only.

## Configuration

Stored in `settings` via `getMetaSetting`/`setMetaSetting`:
`kelpay_merchant_code`, `kelpay_api_token`, `kelpay_base_url`, `kelpay_enabled`,
`kelpay_deposits_enabled`, `kelpay_withdrawals_enabled`, `kelpay_min_deposit`,
`kelpay_max_deposit`, `kelpay_min_withdrawal`, `kelpay_max_withdrawal`.
Admin UI: Settings → Kelpay Mobile Money. `app_url` supplies the public callback URL.

## Database

- `kelpay_deposits`: `deposit_id` (our UUID), `kelpay_status`, `kelpay_response`,
  `kelpay_transaction_id`, `status_check_count`, `wallet_credited`.
- `withdrawals`: `kelpay_payout_id` (our UUID), `kelpay_status`, `kelpay_response`,
  `kelpay_transaction_id`, `status_check_count`.
- `webhook_logs` records every callback.

## Routes

- `GET /api/kelpay/config`, `GET /api/kelpay/operators`, `GET /api/kelpay/exchange-rate` (public)
- `POST /api/kelpay/deposits` (auth, staff blocked)
- `GET /api/kelpay/deposits/:depositId` (auth, ownership check)
- `POST /api/kelpay/callback` (no auth, replies `OK`)
- `GET/PUT /api/admin/kelpay/settings`, `POST /api/admin/kelpay/test`,
  `POST /api/admin/kelpay/test-payout`, `GET /api/admin/kelpay/check/:transactionId`,
  `GET /api/admin/kelpay/balance`
- `POST /api/admin/withdrawals/:id/kelpay-payout`,
  `GET /api/admin/withdrawals/:id/payout-status`,
  `GET /api/clerk/withdrawals/:id/payout-status`

## Deployment

After pulling code, run `psql "$DATABASE_URL" -f migrations/v6-kelpay.sql` on the server,
then `docker compose up --build -d`. Set the merchant code and token in Admin → Settings.
