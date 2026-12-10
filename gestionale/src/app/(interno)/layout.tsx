// Il guscio delle pagine interne: amministratore, soci e collaboratori (tecnici, direttori dei
// lavori, imprese). Chi non è entrato va all'accesso, investitori e clienti alla loro area.
//
// Questo controllo serve a disegnare il guscio giusto, non basta da solo: un layout non si
// riesegue a ogni navigazione tra pagine sorelle e le azioni del server si possono chiamare
// senza passare dalla pagina. Per questo ogni pagina e ogni azione richiamano richiediInterno
// o richiediUtente, e le policy del database decidono comunque cosa si legge e si scrive.
import type { ReactNode } from "react";
import Link from "next/link";
import { Avviso, Guscio } from "@/ui";
import { modalitaDemo } from "@/server/ambiente";
import { comeUtente, richiediUtente } from "@/server/contesto";
import { gruppiDiEsempio } from "@/server/parametri";

export default async function LayoutInterno({ children }: { children: ReactNode }) {
  const utente = await richiediUtente({ ruoli: ["amministratore", "socio", "collaboratore"] });
  // I collaboratori non leggono i parametri (policy parametri_lettura): niente avviso per loro.
  const esempio = utente.ruolo === "collaboratore" ? [] : await comeUtente(utente, gruppiDiEsempio);

  const avvisi =
    esempio.length > 0 ? (
      <Avviso
        variante="striscia"
        tipo="attenzione"
        titolo="Parametri di esempio"
        azioni={utente.eAdmin ? <Link href="/impostazioni/parametri">Sostituiscili</Link> : undefined}
      >
        In vigore ci sono ancora valori di esempio ({esempio.join(", ")}): i conti non usano i numeri veri.
      </Avviso>
    ) : undefined;

  return (
    <Guscio
      utente={{ nome: utente.nome, ruolo: utente.ruolo, id: utente.id }}
      avvisi={avvisi}
      ambiente={modalitaDemo() ? "Dimostrazione: dati inventati" : undefined}
    >
      {children}
    </Guscio>
  );
}
