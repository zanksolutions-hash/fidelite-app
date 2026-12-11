import { env } from "./env.ts";
import nodemailer, { type Transporter } from "nodemailer";

type Mail = { a: string; sujet: string; texte: string; html?: string };

let transport: Transporter | null = null;

/**
 * Envoie un e-mail depuis info@zanksolutions.be par le serveur SMTP d'OVH (port 465, TLS),
 * comme le Worker zank-mail (Supabase bloque les ports 25 et 587, pas le 465). Secrets SMTP_UTILISATEUR et SMTP_MDP posés par l'administrateur.
 * Sans eux (local, tests), l'e-mail est affiché dans la console : rien n'est envoyé.
 * Renvoie true si l'envoi a réussi.
 */
export async function sendMail(mail: Mail): Promise<boolean> {
  const user = env("SMTP_UTILISATEUR");
  const pass = env("SMTP_MDP");
  if (!user || !pass) {
    console.info(`[mail non envoyé : SMTP non configuré] à ${mail.a} — ${mail.sujet}\n${mail.texte}`);
    return false;
  }
  transport ??= nodemailer.createTransport({
    host: env("SMTP_HOTE") || "ssl0.ovh.net",
    port: Number(env("SMTP_PORT") || 465),
    secure: true,
    auth: { user, pass },
  });
  try {
    await transport.sendMail({ from: { name: "ZankFidélité", address: user }, to: mail.a, subject: mail.sujet, text: mail.texte, html: mail.html });
    return true;
  } catch (e) {
    console.error("sendMail", e);
    return false;
  }
}
