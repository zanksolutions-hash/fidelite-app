"use client";

import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { withProgramType } from "@/lib/public-data";
import { callFunction, functionUrl, rpc } from "@/lib/supabase";
import { PublicMessage, PublicShell, type PublicProgram } from "../public-shell";

// Page privée de la carte : /c/carte/#<jeton>. Le jeton reste après le # : il n'est envoyé ni
// au serveur des pages, ni en referrer ; seule la base le lit (card_by_token).

type CardView = {
  serial: string;
  balance: number;
  firstName: string;
  merchant: { id: string; name: string; slug: string };
  version: number;
  news: { body: string; sentAt: string } | null;
  program: (PublicProgram & { type: "STAMPS" | "POINTS" }) | null;
};

export default function CardPage() {
  const [token, setToken] = useState<string | null>(null);
  const [card, setCard] = useState<CardView | null | undefined>(undefined);
  const [qr, setQr] = useState("");
  const [android, setAndroid] = useState(false);

  useEffect(() => {
    const t = window.location.hash.slice(1);
    setToken(t);
    setAndroid(/Android/i.test(navigator.userAgent));
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(t)) return setCard(null);
    rpc<CardView | null>("card_by_token", { p_token: t }).then(async (r) => {
      const c = r.ok ? withProgramType(r.data) : null;
      setCard(c);
      if (c) setQr(await QRCode.toString(c.serial, { type: "svg", margin: 1, errorCorrectionLevel: "M" }));
    });
  }, []);

  const head = (
    <>
      <title>Ma carte</title>
      <meta name="robots" content="noindex, nofollow" />
      <meta name="referrer" content="no-referrer" />
    </>
  );
  if (card === undefined) return <PublicMessage title="Chargement…" />;
  if (!card || !card.program || !token)
    return (
      <>
        {head}
        <PublicMessage title="Carte introuvable">Le lien est peut-être incomplet. Vous pouvez le redemander au commerce, depuis sa page d&apos;inscription.</PublicMessage>
      </>
    );

  const p = card.program;
  const required = p.type === "STAMPS" ? p.stampsRequired : p.pointsRequired;
  const strip = functionUrl("wallet", `/img/bande/${card.merchant.id}/${Math.min(card.balance, required)}-${card.version}.png`);
  const apple = (
    <a key="apple" href={functionUrl("wallet", `/pass/${token}`)} className="flex h-12 items-center justify-center gap-2 rounded-lg bg-black font-medium text-white">
      Ajouter à Apple Wallet
    </a>
  );
  const google = (
    <a key="google" href={functionUrl("wallet", `/google/${token}`)} className="flex h-12 items-center justify-center gap-2 rounded-lg border border-black bg-white font-medium text-black">
      Ajouter à Google Wallet
    </a>
  );

  return (
    <PublicShell merchant={card.merchant} program={p}>
      {head}
      <p className="text-neutral-600">Bonjour {card.firstName},</p>
      <h1 className="mt-1 text-2xl font-semibold">{p.name}</h1>
      {/* Même bande que dans le Wallet (tampons ou barre de progression). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={strip} alt="" width={1125} height={369} className="mt-5 w-full rounded-lg" />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-lg border bg-white p-4">
          <p className="text-xs uppercase text-neutral-500">{p.type === "STAMPS" ? "Tampons" : "Points"}</p>
          <p className="text-2xl font-semibold">
            {card.balance} / {required}
          </p>
        </div>
        <div className="rounded-lg border bg-white p-4">
          <p className="text-xs uppercase text-neutral-500">Récompense</p>
          <p className="font-medium">{p.rewardText}</p>
        </div>
      </div>
      {card.news && (
        <div className="mt-3 rounded-lg border bg-white p-4">
          <p className="text-xs uppercase text-neutral-500">Actu du {new Date(card.news.sentAt).toLocaleDateString("fr-BE", { timeZone: "Europe/Brussels" })}</p>
          <p className="mt-1">{card.news.body}</p>
        </div>
      )}
      <div className="mt-6 space-y-3">{android ? [google, apple] : [apple, google]}</div>
      <div className="mt-8 rounded-lg border bg-white p-4 text-center">
        <div className="mx-auto w-44" dangerouslySetInnerHTML={{ __html: qr }} />
        <p className="mt-2 text-sm text-neutral-500">Sans Wallet, montrez ce code en caisse.</p>
      </div>
      <p className="mt-6 text-xs text-neutral-500">Gardez ce lien pour vous : il donne accès à votre carte.</p>
      <DeleteData token={token} slug={card.merchant.slug} />
    </PublicShell>
  );
}

/** Droit à l'effacement, en deux temps pour éviter un clic malheureux. */
function DeleteData({ token, slug }: { token: string; slug: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!open)
    return (
      <button type="button" className="mt-8 text-sm text-neutral-500 underline" onClick={() => setOpen(true)}>
        Supprimer ma carte et mes données
      </button>
    );
  async function remove() {
    setPending(true);
    const r = await callFunction("public", { action: "delete", token });
    setPending(false);
    if (!r.ok) return setError(r.error);
    router.replace(`/c/?s=${slug}&supprime=1`);
  }
  return (
    <div className="mt-8 space-y-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm">
      <p>Votre carte, votre solde et l&apos;historique de vos passages seront effacés définitivement. La carte disparaîtra de votre Wallet lors de sa prochaine mise à jour, ou supprimez-la vous-même.</p>
      {error && <p className="text-red-700">{error}</p>}
      <div className="flex gap-3">
        <button type="button" disabled={pending} onClick={remove} className="rounded-md bg-red-600 px-3 py-2 font-medium text-white disabled:opacity-60">
          {pending ? "Suppression…" : "Tout supprimer"}
        </button>
        <button type="button" className="px-3 py-2" onClick={() => setOpen(false)}>
          Annuler
        </button>
      </div>
    </div>
  );
}
