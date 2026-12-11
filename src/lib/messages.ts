// Messages affichés pour les codes renvoyés par les fonctions SQL ({ ok: false, code }).
const MESSAGES: Record<string, string> = {
  READONLY: "Abonnement en lecture seule : action bloquée jusqu'au paiement. Une question : info@zanksolutions.be",
  NOT_FOUND: "Introuvable.",
  FULL: "La carte est pleine : offrez d'abord la récompense.",
  NOT_ENOUGH: "Solde insuffisant pour la récompense.",
  NO_PROGRAM: "Configurez d'abord la carte.",
  NOTE: "Motif obligatoire (3 caractères au moins).",
  RANGE: "Solde hors limites.",
  SAME: "Le solde est déjà à cette valeur.",
  DUPLICATE: "Cette carte vient d'être scannée.",
  RATE: "Trop de demandes. Réessayez dans une minute.",
  AMOUNT: "Montant invalide.",
  INVALID_AMOUNT: "Montant invalide.",
  WRONG_TYPE: "Action impossible avec ce programme.",
  NEWS_OFF: "Les actus sont coupées : réglez le nombre d'envois par jour dans « Ma carte ».",
  NEWS_LIMIT: "Limite d'envois atteinte pour les dernières 24 heures.",
  INVALID: "Valeur invalide.",
  FIRST_NAME: "Prénom invalide.",
  EMAIL: "E-mail invalide.",
  DATE: "Date invalide.",
  PLAN: "Formule inconnue.",
  PERIOD: "Fin de période invalide.",
  FORBIDDEN: "Accès refusé.",
  NETWORK: "Service indisponible. Réessayez dans un instant.",
};

export const message = (code: string | undefined, overrides: Record<string, string> = {}) =>
  (code && (overrides[code] ?? MESSAGES[code])) || "Une erreur est survenue. Réessayez.";
