// La testa di ogni parte della scheda di un cantiere: codice, stato, nome e le schede (Riepilogo,
// Computo, Preventivi, SAL…) con quante cose ci sono in ognuna. Il codice porta al riepilogo.
import Link from "next/link";
import type { ReactNode } from "react";
import { EtichettaStato, IntestazionePagina, Schede, type Briciola, type Scheda } from "@/ui";
import { indirizzoCantiere, NOMI_SCHEDE, NOMI_STATI_CANTIERE, SCHEDE_CANTIERE, type SchedaCantiere } from "../_lib/nomi";
import type { CantiereAperto } from "./accesso";

export function TestaCantiere({
  aperto,
  attiva,
  azionePrincipale,
  azioni,
  sottotitolo,
}: {
  aperto: CantiereAperto;
  attiva: SchedaCantiere;
  azionePrincipale?: ReactNode;
  azioni?: ReactNode;
  sottotitolo?: ReactNode;
}) {
  const { cantiere: c, conteggi } = aperto;
  const quante: Partial<Record<SchedaCantiere, number>> = {
    computo: conteggi.computo,
    preventivi: conteggi.preventivi,
    sal: conteggi.sal,
    varianti: conteggi.varianti,
    pagamenti: conteggi.pagamenti,
    diario: conteggi.diario,
    cronoprogramma: conteggi.attivita,
    documenti: conteggi.documenti,
  };
  const schede: Scheda[] = SCHEDE_CANTIERE.map((s) => {
    const conteggio = quante[s];
    return conteggio === undefined ? { etichetta: NOMI_SCHEDE[s], href: indirizzoCantiere(c.id, s) } : { etichetta: NOMI_SCHEDE[s], href: indirizzoCantiere(c.id, s), conteggio };
  });
  const stato = NOMI_STATI_CANTIERE[c.stato];
  return (
    <IntestazionePagina
      briciole={[{ etichetta: "Cantieri", href: "/cantieri" }]}
      sopratitolo={
        <>
          {attiva === "riepilogo" ? c.codice : <Link href={indirizzoCantiere(c.id)}>{c.codice}</Link>}{" "}
          <EtichettaStato tono={stato.tono}>{stato.etichetta}</EtichettaStato>
        </>
      }
      titolo={c.nome}
      sottotitolo={sottotitolo}
      azioni={azioni}
      azionePrincipale={azionePrincipale}
    >
      <Schede etichetta={`Parti del cantiere ${c.codice}`} attiva={indirizzoCantiere(c.id, attiva)} schede={schede} />
    </IntestazionePagina>
  );
}

/**
 * La testa delle pagine dentro una parte (un SAL, un preventivo, una voce del diario): il codice
 * del cantiere porta alla scheda, le briciole alla parte.
 */
export function TestaParte({
  aperto,
  parte,
  titolo,
  azionePrincipale,
  azioni,
  sottotitolo,
}: {
  aperto: CantiereAperto;
  parte: SchedaCantiere;
  titolo: ReactNode;
  azionePrincipale?: ReactNode;
  azioni?: ReactNode;
  sottotitolo?: ReactNode;
}) {
  const { cantiere: c } = aperto;
  const briciole: Briciola[] = [
    { etichetta: "Cantieri", href: "/cantieri" },
    { etichetta: c.codice, href: indirizzoCantiere(c.id) },
  ];
  if (parte !== "riepilogo") briciole.push({ etichetta: NOMI_SCHEDE[parte], href: indirizzoCantiere(c.id, parte) });
  return (
    <IntestazionePagina
      briciole={briciole}
      sopratitolo={
        <>
          <Link href={indirizzoCantiere(c.id)}>{c.codice}</Link> · {c.nome}
        </>
      }
      titolo={titolo}
      sottotitolo={sottotitolo}
      azioni={azioni}
      azionePrincipale={azionePrincipale}
    />
  );
}
