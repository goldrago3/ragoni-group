// Nuovo cantiere: per l'immobile di un cliente (consulenza di Ragoni Renovation) o per una nostra
// operazione. Codice e nome vengono dall'immobile. Si può arrivare con ?operazione= o ?bene=
// dalla scheda dell'operazione o dell'immobile: il modulo parte già scelto.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { eId, opzioniNuovoCantiere } from "@/server/moduli/cantieri";
import { Avviso, IntestazionePagina, parametro, type Parametri } from "@/ui";
import { ModuloCantiere } from "../_parti/ModuloCantiere";
import { Consulente } from "../_parti/parti";
import stili from "../cantieri.module.css";

export const metadata: Metadata = { title: "Nuovo cantiere" };

export default async function PaginaNuovoCantiere({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const opzioni = await opzioniNuovoCantiere(utente);
  const operazione = parametro(parametri, "operazione");
  const bene = parametro(parametri, "bene");
  const senzaScelte = opzioni.beni.length === 0 && opzioni.operazioni.length === 0;

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Cantieri", href: "/cantieri" }]}
        titolo="Nuovo cantiere"
        sottotitolo="Dopo, dalla scheda: squadra, computo, preventivi, cronoprogramma."
      />
      <div className={stili.pagina}>
        {senzaScelte ? (
          <Avviso tipo="attenzione" titolo="Non c'è ancora niente su cui aprire un cantiere">
            Serve l&apos;immobile di un cliente di Ragoni Renovation o un&apos;operazione di Ragoni Group.
          </Avviso>
        ) : null}
        <ModuloCantiere
          opzioni={{
            beni: opzioni.beni.map((b) => ({ valore: b.id, etichetta: `${b.codice} · ${b.nome}` })),
            clienti: opzioni.clienti.map((c) => ({ valore: c.id, etichetta: c.nome })),
            operazioni: opzioni.operazioni.map((o) => ({ valore: o.id, etichetta: `${o.codice} · ${o.nome}` })),
          }}
          iniziali={{
            committente: operazione && eId(operazione) ? "operazione" : "cliente",
            operazioneId: operazione && eId(operazione) ? operazione : "",
            beneId: bene && eId(bene) ? bene : "",
            stato: "preparazione",
          }}
          annulla="/cantieri"
        />
        <Consulente />
      </div>
    </>
  );
}
