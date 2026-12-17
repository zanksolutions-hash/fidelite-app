import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/** Affiche une seule fois les identifiants provisoires après création ou renvoi. */
export function CredentialsResult({ done }: { done: { merchantId: string; email: string; username: string; tempPassword: string; mailed: boolean } }) {
  return (
    <Alert>
      <AlertTitle>Identifiants prêts</AlertTitle>
      <AlertDescription className="space-y-2">
        <p>
          {done.mailed
            ? `Envoyés par e-mail à ${done.email}.`
            : `E-mail non envoyé : transmettez-les vous-même à ${done.email}.`}
        </p>
        <p className="font-mono text-sm">
          Identifiant : {done.username}
          <br />
          E-mail : {done.email}
          <br />
          Mot de passe provisoire : <strong>{done.tempPassword}</strong>
        </p>
        <p className="text-xs text-neutral-500">Ce mot de passe ne sera plus affiché. Il devra être changé à la première connexion.</p>
        <div className="flex flex-wrap gap-4 text-sm">
          <Link className="font-medium underline" href={`/admin/commercant/carte/?id=${done.merchantId}`}>
            Configurer la carte avec le commerçant
          </Link>
          <Link className="underline" href={`/admin/commercant/?id=${done.merchantId}`}>
            Ouvrir la fiche du commerçant
          </Link>
        </div>
      </AlertDescription>
    </Alert>
  );
}
