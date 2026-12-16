import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { zipSync } from "fflate";
import forge from "node-forge";

// Assemblage et signature d'un .pkpass (zip de pass.json, images, manifest.json et signature).
// La signature est un PKCS#7 détaché du manifest, avec le certificat du Pass Type ID
// et le certificat intermédiaire Apple WWDR (G4).

export type AppleCerts = {
  passTypeId: string; // ex. pass.be.zanksolutions.fidelite
  teamId: string;
  cert: string; // PEM du certificat du Pass Type ID
  key: string; // PEM de la clé privée
  keyPassword?: string;
  wwdr: string; // PEM du certificat Apple WWDR G4
};

/** Accepte un PEM brut ou un PEM encodé en base64 sur une ligne (plus simple dans .env et wrangler). */
export const readPem = (v: string) => (v.trim().startsWith("-----") ? v.trim() : Buffer.from(v.trim(), "base64").toString("utf8"));

/** manifest.json : empreinte SHA-1 de chaque fichier, exigée par Apple. */
export function manifest(files: Record<string, Uint8Array>) {
  const m: Record<string, string> = {};
  for (const [name, bytes] of Object.entries(files)) m[name] = createHash("sha1").update(bytes).digest("hex");
  return new TextEncoder().encode(JSON.stringify(m));
}

export function signManifest(manifestBytes: Uint8Array, c: AppleCerts): Uint8Array {
  const cert = forge.pki.certificateFromPem(c.cert);
  const wwdr = forge.pki.certificateFromPem(c.wwdr);
  const key = c.keyPassword ? forge.pki.decryptRsaPrivateKey(c.key, c.keyPassword) : forge.pki.privateKeyFromPem(c.key);
  if (!key) throw new Error("Clé privée Apple illisible (mot de passe ?)");
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(Buffer.from(manifestBytes).toString("binary"));
  p7.addCertificate(cert);
  p7.addCertificate(wwdr);
  p7.addSigner({
    key,
    certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() as unknown as string },
    ],
  });
  p7.sign({ detached: true });
  return Uint8Array.from(Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), "binary"));
}

/** Construit le fichier .pkpass à partir de pass.json et des images. */
export function makePkpass(passJson: object, images: Record<string, Uint8Array>, certs: AppleCerts): Uint8Array {
  const files: Record<string, Uint8Array> = { "pass.json": new TextEncoder().encode(JSON.stringify(passJson)), ...images };
  const man = manifest(files);
  return zipSync({ ...files, "manifest.json": man, signature: signManifest(man, certs) }, { level: 6 });
}
