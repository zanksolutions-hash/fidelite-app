import type { Card, Customer, Location, LoyaltyProgram, Merchant } from "./types.ts";

// Contenu du pass.json (gabarit Apple « storeCard »). Séparé pour être testé sans certificat.

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

/** Solde affiché : « 3 / 10 » en tampons, « 35 / 100 » en points. */
export function balanceText(program: Pick<LoyaltyProgram, "type" | "stampsRequired" | "pointsRequired">, balance: number) {
  return `${balance} / ${program.type === "STAMPS" ? program.stampsRequired : program.pointsRequired}`;
}

export function passJson(p: {
  card: Pick<Card, "serial" | "appleAuthToken" | "balance">;
  customer: Pick<Customer, "firstName">;
  merchant: Pick<Merchant, "name">;
  program: LoyaltyProgram;
  locations: Pick<Location, "latitude" | "longitude" | "relevantText">[];
  certs: { passTypeId: string; teamId: string };
  hasLogo: boolean;
  /** Dernière actu du commerce : au verso, avec notification sur l'écran verrouillé quand elle change. */
  news?: string | null;
  /** Adresse du web service PassKit (https obligatoire), absente = carte jamais mise à jour. */
  webServiceURL?: string;
}) {
  const { program } = p;
  const required = program.type === "STAMPS" ? program.stampsRequired : program.pointsRequired;
  const left = Math.max(0, required - p.card.balance);
  const unit = program.type === "STAMPS" ? "tampon" : "point";
  const back = [
    p.news && { key: "news", label: "Actu", value: p.news, changeMessage: "%@" },
    { key: "customer", label: "Client", value: p.customer.firstName },
    { key: "reward", label: "Récompense", value: program.rewardText },
    program.type === "POINTS" && { key: "rule", label: "Règle", value: `${program.pointsPerEuro} point${program.pointsPerEuro > 1 ? "s" : ""} par euro dépensé` },
    program.openingHours && { key: "hours", label: "Horaires", value: program.openingHours },
    program.phone && { key: "phone", label: "Téléphone", value: program.phone },
    program.website && { key: "website", label: "Site web", value: program.website },
    program.terms && { key: "terms", label: "Conditions", value: program.terms },
  ].filter(Boolean);

  return {
    formatVersion: 1,
    passTypeIdentifier: p.certs.passTypeId,
    teamIdentifier: p.certs.teamId,
    serialNumber: p.card.serial,
    // Jeton propre à la carte : il protège les appels du web service PassKit.
    authenticationToken: p.card.appleAuthToken,
    ...(p.webServiceURL ? { webServiceURL: p.webServiceURL } : {}),
    organizationName: p.merchant.name,
    description: program.name,
    ...(p.hasLogo ? {} : { logoText: p.merchant.name }),
    backgroundColor: rgb(program.backgroundColor),
    foregroundColor: rgb(program.foregroundColor),
    labelColor: rgb(program.labelColor),
    sharingProhibited: true,
    // Le QR ne contient que l'identifiant opaque de la carte.
    barcodes: [{ format: "PKBarcodeFormatQR", message: p.card.serial, messageEncoding: "iso-8859-1" }],
    locations: p.locations
      .filter((l) => l.latitude != null && l.longitude != null)
      .slice(0, 10)
      .map((l) => ({ latitude: l.latitude, longitude: l.longitude, ...(l.relevantText ? { relevantText: l.relevantText } : {}) })),
    storeCard: {
      headerFields: [{ key: "balance", label: program.type === "STAMPS" ? "Tampons" : "Points", value: balanceText(program, p.card.balance), changeMessage: "Solde : %@" }],
      // La bande montre les tampons ; en points, le solde s'écrit en grand par-dessus la barre.
      // Thème « éditorial » : le nombre de tampons aussi, au-dessus de la jauge.
      primaryFields:
        program.type === "POINTS"
          ? [{ key: "points", label: "Solde", value: `${p.card.balance} points` }]
          : program.theme === "editorial"
            ? [{ key: "stamps", label: "Tampons", value: `${p.card.balance} sur ${program.stampsRequired}` }]
            : [],
      secondaryFields: [
        { key: "rewardFront", label: left ? "Récompense" : "Récompense disponible", value: program.rewardText },
        {
          key: "left",
          label: left ? "Encore" : "À demander",
          value: left ? `${left} ${unit}${left > 1 ? "s" : ""}` : "en caisse",
          textAlignment: "PKTextAlignmentRight",
        },
      ],
      backFields: back,
    },
  };
}
