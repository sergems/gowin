// DRC mobile-number validation for Kelpay mobile money (frontend mirror).
export const DRC_MOBILE_PREFIXES = [
  "81", "82", "83", "86", // Vodacom M-Pesa
  "80", "84", "85", "89", // Orange
  "97", "98", "99", // Airtel
  "90", "91", // Afrimoney
];

export function normalizeDRCPhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let s = String(input).trim().replace(/[\s\-().]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (s.startsWith("00243")) s = s.slice(5);
  else if (s.startsWith("243")) s = s.slice(3);
  else if (s.startsWith("0")) s = s.slice(1);
  if (!/^\d{9}$/.test(s)) return null;
  if (!DRC_MOBILE_PREFIXES.includes(s.slice(0, 2))) return null;
  return "243" + s;
}

export function isValidDRCMobileNumber(input: string | null | undefined): boolean {
  return normalizeDRCPhone(input) !== null;
}
