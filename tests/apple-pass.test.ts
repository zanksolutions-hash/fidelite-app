import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import forge from "node-forge";
import { describe, expect, it } from "vitest";
import { passJson } from "@shared/pass-json.ts";
import { makePkpass, readPem, type AppleCerts } from "@shared/pkpass.ts";
import { solidPng } from "@shared/png.ts";
import { defaultProgram } from "@shared/program.ts";
import type { LoyaltyProgram } from "@shared/types.ts";

/** Fausse chaîne Apple (autorité « WWDR » + certificat de pass), pour tester la signature sans compte Apple. */
function fakeCerts(): AppleCerts {
  const mk = (subject: forge.pki.CertificateField[], issuer: forge.pki.CertificateField[], signKey?: forge.pki.rsa.PrivateKey) => {
    const keys = forge.pki.rsa.generateKeyPair(1024);
    const c = forge.pki.createCertificate();
    c.publicKey = keys.publicKey;
    c.serialNumber = "01";
    c.validity.notBefore = new Date();
    c.validity.notAfter = new Date(Date.now() + 86400000);
    c.setSubject(subject);
    c.setIssuer(issuer);
    c.sign(signKey ?? keys.privateKey, forge.md.sha256.create());
    return { c, keys };
  };
  const caName = [{ name: "commonName", value: "Apple Worldwide Developer Relations Certification Authority (test)" }];
  const ca = mk(caName, caName);
  const leaf = mk([{ name: "commonName", value: "Pass Type ID: pass.be.test" }, { shortName: "OU", value: "TEAM123456" }], caName, ca.keys.privateKey);
  return {
    passTypeId: "pass.be.test",
    teamId: "TEAM123456",
    cert: forge.pki.certificateToPem(leaf.c),
    key: forge.pki.privateKeyToPem(leaf.keys.privateKey),
    wwdr: forge.pki.certificateToPem(ca.c),
  };
}

const program = { ...defaultProgram("Boulangerie"), merchantId: "m", logoKey: null, iconKey: null, stripKey: null, updatedAt: new Date() } as unknown as LoyaltyProgram;
const base = {
  card: { serial: "SERIAL-opaque-123", appleAuthToken: "token-token-token-token", balance: 3 },
  customer: { firstName: "Camille" },
  merchant: { name: "Boulangerie Démo" },
  program,
  certs: { passTypeId: "pass.be.test", teamId: "TEAM123456" },
};

describe("pass.json", () => {
  it("décrit une storeCard avec solde, QR opaque et couleurs Apple", () => {
    const j = passJson({ ...base, locations: [], hasLogo: false });
    expect(j.serialNumber).toBe("SERIAL-opaque-123");
    expect(j.barcodes[0].message).toBe("SERIAL-opaque-123");
    expect(j.backgroundColor).toBe("rgb(26, 26, 26)");
    expect(j.logoText).toBe("Boulangerie Démo");
    expect(j.storeCard.headerFields[0].value).toBe("3 / 10");
    expect(j.storeCard.primaryFields).toHaveLength(0); // les tampons sont dessinés dans la bande
    expect(j.storeCard.secondaryFields[1]).toMatchObject({ label: "Encore", value: "7 tampons" });
    const ready = passJson({ ...base, card: { ...base.card, balance: 10 }, locations: [], hasLogo: false });
    expect(ready.storeCard.secondaryFields[0].label).toBe("Récompense disponible");
    expect(JSON.stringify(j)).not.toContain("Camille@"); // aucun e-mail
    // Thème éditorial : le nombre de tampons s'écrit en grand sur la bande.
    const ed = passJson({ ...base, program: { ...program, theme: "editorial" }, locations: [], hasLogo: false });
    expect(ed.storeCard.primaryFields[0]).toMatchObject({ label: "Tampons", value: "3 sur 10" });
  });
  it("garde 10 positions au plus et ignore celles sans coordonnées", () => {
    const locs = [...Array(12)].map((_, i) => ({ latitude: 50 + i / 100, longitude: 4, relevantText: i ? null : "Votre café vous attend" }));
    const j = passJson({ ...base, locations: [{ latitude: null, longitude: null, relevantText: null }, ...locs], hasLogo: true });
    expect(j.locations).toHaveLength(10);
    expect(j.locations[0]).toEqual({ latitude: 50, longitude: 4, relevantText: "Votre café vous attend" });
    expect(j.logoText).toBeUndefined();
    expect(j.storeCard.primaryFields).toHaveLength(0);
  });
});

describe(".pkpass", () => {
  it("contient pass.json, manifest SHA-1 exact et signature PKCS#7 valide", () => {
    const certs = fakeCerts();
    const icon = solidPng(87, "#e8590c");
    expect([...icon.subarray(1, 4)]).toEqual([0x50, 0x4e, 0x47]); // « PNG »
    const zip = unzipSync(makePkpass(passJson({ ...base, locations: [], hasLogo: false }), { "icon.png": icon }, certs));
    expect(Object.keys(zip).sort()).toEqual(["icon.png", "manifest.json", "pass.json", "signature"]);

    const man = JSON.parse(new TextDecoder().decode(zip["manifest.json"]));
    for (const f of ["icon.png", "pass.json"]) expect(man[f]).toBe(createHash("sha1").update(zip[f]).digest("hex"));

    // Signature : 2 certificats, empreinte du manifest dans les attributs signés, signature RSA vérifiable.
    const p7 = forge.pkcs7.messageFromAsn1(forge.asn1.fromDer(Buffer.from(zip.signature).toString("binary"))) as forge.pkcs7.PkcsSignedData & {
      rawCapture: { signature: string; authenticatedAttributes: forge.asn1.Asn1[] };
    };
    expect(p7.certificates).toHaveLength(2);
    const attrs = p7.rawCapture.authenticatedAttributes;
    const digestAttr = attrs.find((a) => forge.asn1.derToOid((a.value as forge.asn1.Asn1[])[0].value as string) === forge.pki.oids.messageDigest)!;
    const digest = ((digestAttr.value as forge.asn1.Asn1[])[1].value as forge.asn1.Asn1[])[0].value as string;
    expect(Buffer.from(digest, "binary").toString("hex")).toBe(createHash("sha256").update(zip["manifest.json"]).digest("hex"));
    const set = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SET, true, attrs);
    const md = forge.md.sha256.create().update(forge.asn1.toDer(set).getBytes());
    const pub = forge.pki.certificateFromPem(certs.cert).publicKey as forge.pki.rsa.PublicKey;
    expect(pub.verify(md.digest().getBytes(), p7.rawCapture.signature)).toBe(true);
  });
  it("lit un PEM brut ou encodé en base64", () => {
    const pem = "-----BEGIN X-----\nabc\n-----END X-----";
    expect(readPem(pem)).toBe(pem);
    expect(readPem(Buffer.from(pem).toString("base64"))).toBe(pem);
  });
});
