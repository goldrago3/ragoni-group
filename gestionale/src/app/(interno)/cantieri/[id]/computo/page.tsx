// Il computo metrico del cantiere: le lavorazioni con categoria, unità, quantità, prezzo
// unitario di riferimento e importo. È la stima di Ragoni: la vedono interni, tecnico, direttore
// dei lavori e cliente. L'impresa vede le stesse lavorazioni e quantità senza i prezzi
// (funzione lavorazioni_cantiere): il suo prezzo lo fa nel preventivo.
import type { Metadata } from "next";
import { sommaImporti } from "@/conti";
import { richiediUtente } from "@/server/contesto";
import { computoDi, lavorazioniCantiere, type LavorazioneComputo, type VoceComputo } from "@/server/moduli/cantieri";
import { Assente, Dato, ElencoDati, Importo, Numero, Pulsante, Sezione, Tabella, Vuoto, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { indirizzoCantiere } from "../../_lib/nomi";
import { apriCantiere, RUOLI_CANTIERI } from "../../_parti/accesso";
import { TestaCantiere } from "../../_parti/TestaCantiere";
import stili from "../../cantieri.module.css";

export const metadata: Metadata = { title: "Computo metrico" };

type Riga = LavorazioneComputo & Partial<Pick<VoceComputo, "prezzo_riferimento" | "importo">>;

function colonne(conPrezzi: boolean): Colonna<Riga>[] {
  const base: Colonna<Riga>[] = [
    {
      chiave: "descrizione",
      titolo: "Lavorazione",
      principale: true,
      larghezza: "larga",
      cella: (v) => (
        <span className={stili.rigaVoce}>
          <span>{v.descrizione}</span>
          {v.codice ? <span className={stili.rigaDettaglio}>Prezzario regionale {v.codice}</span> : null}
        </span>
      ),
    },
    { chiave: "categoria", titolo: "Categoria", cella: (v) => v.categoria },
    { chiave: "quantita", titolo: "Quantità", tipo: "numero", cella: (v) => <Numero valore={v.quantita} decimali={2} unita={v.unita_misura} /> },
  ];
  if (!conPrezzi) return base;
  return [
    ...base,
    {
      chiave: "prezzo",
      titolo: "Prezzo unitario",
      tipo: "numero",
      cella: (v) => (v.prezzo_riferimento === null || v.prezzo_riferimento === undefined ? <Assente /> : <Importo valore={v.prezzo_riferimento} />),
    },
    { chiave: "importo", titolo: "Importo", tipo: "numero", cella: (v) => (v.prezzo_riferimento === null ? <Assente /> : <Importo valore={v.importo} />) },
  ];
}

export default async function PaginaComputo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const { id } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const { cantiere: c, interno, vedeTutto } = aperto;
  const voci: Riga[] = vedeTutto ? await computoDi(utente, c.id) : await lavorazioniCantiere(utente, c.id);
  const totale = sommaImporti(voci.map((v) => v.importo ?? 0));
  const senzaPrezzo = voci.filter((v) => v.prezzo_riferimento === null).length;
  const categorie = [...new Set(voci.map((v) => v.categoria))];
  const nuova = `${indirizzoCantiere(c.id, "computo")}/nuova`;

  return (
    <>
      <TestaCantiere
        aperto={aperto}
        attiva="computo"
        azionePrincipale={
          interno ? (
            <Pulsante href={nuova} icona="piu">
              Aggiungi voce
            </Pulsante>
          ) : undefined
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {!vedeTutto ? (
          <p className={stili.nota}>Le lavorazioni e le quantità del computo. Il prezzo lo scrive la tua impresa nel preventivo, voce per voce.</p>
        ) : null}
        {voci.length === 0 ? (
          <Vuoto
            titolo="Computo vuoto"
            azione={
              interno ? (
                <Pulsante href={nuova} icona="piu">
                  Aggiungi la prima voce
                </Pulsante>
              ) : undefined
            }
          >
            {interno
              ? "Le lavorazioni con quantità e prezzo di riferimento: sono la base per chiedere i preventivi e confrontarli."
              : "Ragoni non ha ancora scritto il computo di questo cantiere."}
          </Vuoto>
        ) : (
          <>
            <Tabella
              didascalia="Voci del computo metrico"
              colonne={colonne(vedeTutto)}
              righe={voci}
              chiave={(v) => v.id}
              collegamento={interno ? (v) => `${indirizzoCantiere(c.id, "computo")}/${v.id}` : undefined}
              totali={vedeTutto ? { importo: <Importo valore={totale} /> } : undefined}
              etichettaTotali="Totale del computo"
              nota={vedeTutto ? "Prezzi IVA esclusa. È la stima di Ragoni: le imprese non vedono i prezzi di riferimento." : undefined}
            />
            {vedeTutto && categorie.length > 1 ? (
              <Sezione titolo="Per categoria" livello={2}>
                <ElencoDati colonne={2}>
                  {categorie.map((categoria) => (
                    <Dato key={categoria} termine={categoria} numero>
                      <Importo valore={sommaImporti(voci.filter((v) => v.categoria === categoria).map((v) => v.importo ?? 0))} decimali={0} />
                    </Dato>
                  ))}
                </ElencoDati>
              </Sezione>
            ) : null}
            {vedeTutto && senzaPrezzo > 0 ? (
              <p className={stili.nota}>
                {senzaPrezzo === 1 ? "1 voce non ha" : `${senzaPrezzo} voci non hanno`} il prezzo di riferimento: il totale del computo è incompleto.
              </p>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}
