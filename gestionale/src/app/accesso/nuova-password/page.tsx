// Il link di recupero (dall'email). Come per l'invito, si consuma solo con il pulsante.
import type { Metadata } from "next";
import Link from "next/link";
import { Avviso, parametro, Pulsante, type Parametri } from "@/ui";
import { MESSAGGI } from "@/server/auth/accesso";
import { apriRecupero } from "../azioni";
import stili from "../accesso.module.css";

export const metadata: Metadata = { title: "Password nuova" };

export default async function PaginaNuovaPassword({ searchParams }: { searchParams: Promise<Parametri> }) {
  const parametri = await searchParams;
  const token = parametro(parametri, "token_hash") ?? "";
  const errore = parametro(parametri, "errore") === "link" || !token || parametro(parametri, "type") !== "recovery";

  return (
    <>
      <div className={stili.testa}>
        <h1 className="titolo-1">Password nuova</h1>
        <p>Premi «Continua» per scegliere la password nuova.</p>
      </div>
      {errore ? (
        <>
          <Avviso tipo="errore" ruolo="alert" titolo={MESSAGGI.link} />
          <div className={stili.collegamenti}>
            <Link href="/accesso/recupero">Chiedi un link nuovo</Link>
          </div>
        </>
      ) : (
        <form action={apriRecupero} className={stili.modulo}>
          <input type="hidden" name="token_hash" value={token} />
          <div className={stili.comandi}>
            <Pulsante type="submit" pieno>
              Continua
            </Pulsante>
          </div>
        </form>
      )}
    </>
  );
}
