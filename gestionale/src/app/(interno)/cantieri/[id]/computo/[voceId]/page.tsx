// Una voce del computo metrico: nuova (indirizzo «nuova») o da correggere. Il computo lo
// scrivono amministratore e soci; si può partire da un prezzo del prezziario (le ultime righe
// per lavorazione e impresa, con il Prezzario regionale come riferimento).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatoData, formatoEuro } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { computoDi, voceComputo } from "@/server/moduli/cantieri";
import { prezziRecenti } from "@/server/moduli/prezziario";
import { Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { inCampo } from "../../../_lib/campi";
import { indirizzoCantiere, NOMI_FONTI_PREZZO } from "../../../_lib/nomi";
import { apriCantiere, idDallIndirizzo } from "../../../_parti/accesso";
import { ModuloVoceComputo } from "../../../_parti/ModuloVoceComputo";
import { Conferma } from "../../../_parti/parti";
import { TestaParte } from "../../../_parti/TestaCantiere";
import { eliminaVoceComputoAzione } from "../../../azioni";
import type { PrezzoProposto } from "../../../tipi";
import stili from "../../../cantieri.module.css";

export const metadata: Metadata = { title: "Voce del computo" };

export default async function PaginaVoceComputo({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; voceId: string }>;
  searchParams: Promise<Parametri>;
}) {
  const utente = await richiediInterno();
  const { id, voceId } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const c = aperto.cantiere;
  const nuova = voceId === "nuova";
  const [voce, computo, prezzi] = await Promise.all([
    nuova ? Promise.resolve(null) : voceComputo(utente, c.id, idDallIndirizzo(voceId)),
    computoDi(utente, c.id),
    prezziRecenti(utente),
  ]);
  if (!nuova && !voce) notFound();

  const proposti: PrezzoProposto[] = prezzi.map((p) => ({
    id: p.id,
    etichetta: `${p.lavorazione}: ${formatoEuro(p.prezzoUnitario)} al ${p.unitaMisura} (${p.impresaNome ?? NOMI_FONTI_PREZZO[p.fonte]}, ${formatoData(p.data)})`,
    categoria: p.categoria,
    lavorazione: p.lavorazione,
    unitaMisura: p.unitaMisura,
    prezzo: p.prezzoUnitario,
    codiceRegionale: p.codiceRegionale,
  }));
  const categorie = [...new Set([...computo.map((v) => v.categoria), ...prezzi.map((p) => p.categoria)])].sort((a, b) => a.localeCompare(b, "it"));
  const ritorno = indirizzoCantiere(c.id, "computo");

  return (
    <>
      <TestaParte
        aperto={aperto}
        parte="computo"
        titolo={voce ? voce.descrizione : "Nuova voce del computo"}
        azioni={
          voce ? (
            <Conferma
              id="elimina-voce"
              titolo="Togliere la voce dal computo?"
              descrizione="Le voci dei preventivi e dei SAL collegate restano, senza voce di computo: il confronto tra imprese non le conta più per questa lavorazione."
              apri={{ etichetta: "Togli dal computo", variante: "secondario" }}
              conferma="Togli la voce"
              azione={eliminaVoceComputoAzione}
              campi={{ cantiereId: c.id, voceId: voce.id }}
            />
          ) : undefined
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <Sezione titolo={voce ? "Dati della voce" : "Dati della lavorazione"} descrizione="Prezzi IVA esclusa. L'importo è quantità per prezzo unitario.">
          <ModuloVoceComputo
            cantiereId={c.id}
            voceId={voce?.id}
            iniziali={
              voce
                ? {
                    codice: voce.codice ?? "",
                    categoria: voce.categoria,
                    descrizione: voce.descrizione,
                    unitaMisura: voce.unita_misura,
                    quantita: inCampo(voce.quantita),
                    prezzoRiferimento: inCampo(voce.prezzo_riferimento),
                  }
                : {}
            }
            prezzi={proposti}
            categorie={categorie}
            annulla={ritorno}
          />
        </Sezione>
      </div>
    </>
  );
}
