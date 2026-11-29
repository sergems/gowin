const FR_MESSAGES: Array<[RegExp, string | ((m: RegExpMatchArray) => string)]> = [
  [/^Insufficient (USD|CDF) wallet balance\.?$/i, (m) => `Solde insuffisant dans le portefeuille ${m[1].toUpperCase()}.`],
  [/^Insufficient wallet balance\.?$/i, "Solde du portefeuille insuffisant."],
  [/^Insufficient balance\.?$/i, "Solde insuffisant."],
  [/^Invalid credentials\.?$/i, "Identifiants invalides."],
  [/^User not found\.?$/i, "Utilisateur introuvable."],
  [/^Unauthorized\.?$/i, "Non autorisé."],
  [/^Forbidden\.?$/i, "Accès refusé."],
  [/^Not found\.?$/i, "Introuvable."],
  [/^Too many requests\. Please try again later\.?$/i, "Trop de requêtes. Veuillez réessayer plus tard."],
  [/^Authentication Required$/i, "Connexion requise"],
  [/^Please login to place a bet\.?$/i, "Veuillez vous connecter pour placer un pari."],
  [/^Phone number required$/i, "Numéro de téléphone requis"],
  [/^Go to your Profile and add a mobile number before placing bets\.?$/i, "Ajoutez un numéro de mobile dans votre profil avant de placer des paris."],
  [/^Failed to place bet$/i, "Impossible de placer le pari"],
  [/^An error occurred\.?$/i, "Une erreur s'est produite. Veuillez réessayer."],
  [/^Something went wrong\. Please try again\.?$/i, "Une erreur s'est produite. Veuillez réessayer."],
  [/^Booking failed$/i, "Échec de la réservation"],
  [/^Share failed$/i, "Échec du partage"],
  [/^Replay failed$/i, "Échec de la reprise"],
  [/^Failed to load bet$/i, "Impossible de charger le pari"],
  [/^Failed to share bet$/i, "Impossible de partager le pari"],
  [/^Failed to book bet$/i, "Impossible de réserver le pari"],
  [/^Code not found$/i, "Code introuvable"],
  [/^Bet Placed Successfully$/i, "Pari placé avec succès"],
  [/^Bet slip odds updated$/i, "Cotes du coupon mises à jour"],
  [/^Market temporarily suspended$/i, "Marché temporairement suspendu"],
  [/^Maximum selections reached$/i, "Nombre maximum de sélections atteint"],
  [/^Nothing to replay$/i, "Rien à rejouer"],
  [/^Bet slip reloaded$/i, "Coupon rechargé"],
  [/^Error$/i, "Erreur"],
  [/^Success$/i, "Succès"],
  [/^Save failed$/i, "Échec de l'enregistrement"],
  [/^Test failed$/i, "Échec du test"],
  [/^Sync failed$/i, "Échec de la synchronisation"],
  [/^Failed$/i, "Échec"],
  [/^Copied!?$/i, "Copié !"],
  [/^Copied$/i, "Copié"],
  [/^Update failed$/i, "Échec de la mise à jour"],
  [/^Action failed$/i, "Échec de l'action"],
  [/^Could not save limits$/i, "Impossible d'enregistrer les limites"],
  [/^Failed to load responsible gambling settings$/i, "Impossible de charger les paramètres de jeu responsable"],
  [/^You must set your phone number in your profile before placing bets\.?$/i, "Vous devez ajouter votre numéro de téléphone dans votre profil avant de placer des paris."],
  [/^One or more events have already started or are no longer open for betting\. Remove them and try again\.?$/i, "Un ou plusieurs événements ont déjà commencé ou ne sont plus ouverts aux paris. Retirez-les puis réessayez."],
  [/^One or more selected odds are no longer available\. Please refresh and try again\.?$/i, "Une ou plusieurs cotes sélectionnées ne sont plus disponibles. Veuillez actualiser et réessayer."],
  [/^One or more selected markets are currently suspended\.?$/i, "Un ou plusieurs marchés sélectionnés sont actuellement suspendus."],
  [/^Maximum of (\d+) selections allowed\.?$/i, (m) => `Maximum de ${m[1]} sélections autorisé.`],
  [/^This bet exceeds your (.+)$/i, (m) => `Ce pari dépasse votre ${m[1]}`],
  [/^Wallet not found\.?$/i, "Portefeuille introuvable."],
  [/^Voucher not found\.?$/i, "Bon introuvable."],
  [/^This voucher has already been redeemed\.?$/i, "Ce bon a déjà été utilisé."],
  [/^Invalid voucher code\.?$/i, "Code de bon invalide."],
  [/^Mobile money deposits are not currently available\.?$/i, "Les dépôts Mobile Money ne sont pas disponibles pour le moment."],
  [/^Amount must be between (.+) and (.+)$/i, (m) => `Le montant doit être compris entre ${m[1]} et ${m[2]}.`],
  [/^Withdrawal amount exceeds available balance\.?$/i, "Le montant du retrait dépasse le solde disponible."],
  [/^Cash Out is not available for this ticket\.?$/i, "Le Cash Out n'est pas disponible pour ce ticket."],
  [/^Account is disabled or suspended\.?$/i, "Le compte est désactivé ou suspendu."],
];

function translateIfFrench(msg: string): string {
  const lang = typeof document !== "undefined" ? document.documentElement.lang : "en";
  if (lang !== "fr") return msg;
  for (const [re, out] of FR_MESSAGES) {
    const m = msg.match(re);
    if (m) return typeof out === "function" ? out(m) : out;
  }
  return msg;
}

export function friendlyError(err: unknown, fallback = "Something went wrong. Please try again."): string {
  const raw =
    typeof err === "string" ? err :
    err && typeof err === "object" && "message" in err && typeof (err as any).message === "string"
      ? (err as any).message
      : "";
  let msg = raw.trim();
  const lang = typeof document !== "undefined" ? document.documentElement.lang : "en";
  const defaultFallback = lang === "fr" ? "Une erreur s'est produite. Veuillez réessayer." : fallback;
  if (!msg) return defaultFallback;

  // Strip common technical HTTP/status prefixes, keep the human message after them.
  msg = msg
    .replace(/^HTTP\s+\d{3}\s+[A-Za-z ]+:\s*/i, "")
    .replace(/^Request failed with status code\s+\d{3}:?\s*/i, "")
    .replace(/^Error:\s*/i, "")
    .trim();

  const technical = [
    /failed to fetch/i,
    /networkerror/i,
    /network request failed/i,
    /load failed/i,
    /econn/i,
    /enotfound/i,
    /etimedout/i,
    /aborterror/i,
    /the operation was aborted/i,
    /unexpected token/i,
    /json/i,
    /<!doctype/i,
    /<html/i,
    /typeerror/i,
    /referenceerror/i,
    /syntaxerror/i,
    /cannot read/i,
    /undefined is not/i,
    /null is not/i,
    /is not a function/i,
    /is not defined/i,
    /internal server error/i,
    /status code 5\d\d/i,
    /request failed with status code/i,
    /^http\s+\d{3}/i,
  ];
  if (technical.some((r) => r.test(msg))) return defaultFallback;
  // Avoid very long/raw object dumps
  if (msg.length > 180 || msg.includes("{") || msg.includes("stack")) return defaultFallback;
  return translateIfFrench(msg);
}
