// Un preventivo del cantiere: nuovo (indirizzo «nuovo», solo amministratore e soci) o già
// registrato. Gli interni scrivono i prezzi dell'impresa voce per voce del computo, scelgono o
// scartano il preventivo e registrano i prezzi nel prezziario (righe nuove, mai sovrascritte).
// Tecnico, direttore dei lavori e l'impresa del preventivo lo leggono (RLS).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { centesimi } from "@/conti";
import { richiediUtente } from "@/server/contesto";
import { computoDi, impreseOpzioni, leggiPreventivo, vociPreventivi, type VocePreventivo } from "@/server/moduli/cantieri";
import { Assente, Avviso, Data, Dato, ElencoDati, Importo, Numero, Pulsante, Sezione, Tabella, Vuoto, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { inCampo } from "../../../_lib/campi";
import { indirizzoCantiere, NOMI_STATI_PREVENTIVO, type StatoPreventivo } from "../../../_lib/nomi";
import { apriCantiere, idDallIndirizzo, oggi, RUOLI_CANTIERI } from "../../../_parti/accesso";
import { ModuloPreventivo, ModuloVociPreventivo, type RigaPreventivoIniziale } from "../../../_parti/ModuliPreventivi";
import { Conferma, Consulente, Stato } from "../../../_parti/parti";
import { TestaParte } from "../../../_parti/TestaCantiere";
import { eliminaPreventivoAzione, registraPrezziPreventivoAzione, statoPreventivoAzione } from "../../../azioni";
import stili from "../../../cantieri.module.css";

export const metadata: Metadata = { title: "Preventivo" };

/** Con il prezzo unitario l'importo si ricalcola; senza (voce a corpo) si scrive. */
function riga(v: VocePreventivo, computoVoceId: string | undefined, categoria?: string): RigaPreventivoIniziale {
  return {
    id: v.id,
    computoVoceId,
    categoria,
    descrizione: v.descrizione,
    unitaMisura: v.unita_misura ?? "",
    quantita: inCampo(v.quantita),
    prezzoUnitario: inCampo(v.prezzo_unitario),
    importo: v.prezzo_unitario === null ? inCampo(v.importo) : "",
  };
}

const COLONNE_VOCI: Colonna<VocePreventivo>[] = [
  { chiave: "descrizione", titolo: "Voce", principale: true, larghezza: "larga", cella: (v) => v.descrizione },
  { chiave: "quantita", titolo: "Quantità", tipo: "numero", cella: (v) => <Numero valore={v.quantita} decimali={2} unita={v.unita_misura ?? undefined} /> },
  { chiave: "prezzo", titolo: "Prezzo unitario", tipo: "numero", cella: (v) => (v.prezzo_unitario === null ? <Assente /> : <Importo valore={v.prezzo_unitario} />) },
  { chiave: "importo", titolo: "Importo", tipo: "numero", cella: (v) => <Importo valore={v.importo} /> },
];

/** I cambi di stato che hanno senso da ogni stato (tutti tornano indietro con un altro cambio). */
const CAMBI: Record<StatoPreventivo, { stato: StatoPreventivo; etichetta: string }[]> = {
  richiesto: [
    { stato: "ricevuto", etichetta: "Segna ricevuto" },
    { stato: "scartato", etichetta: "Scarta" },
  ],
  ricevuto: [
    { stato: "scelto", etichetta: "Scegli questo preventivo" },
    { stato: "scartato", etichetta: "Scarta" },
  ],
  scelto: [{ stato: "ricevuto", etichetta: "Togli la scelta" }],
  scartato: [{ stato: "ricevuto", etichetta: "Rimetti tra i ricevuti" }],
};

export default async function PaginaPreventivo({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; preventivoId: string }>;
  searchParams: Promise<Parametri>;
}) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const { id, preventivoId } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const { cantiere: c, interno } = aperto;
  const elenco = indirizzoCantiere(c.id, "preventivi");

  if (preventivoId === "nuovo") {
    // Registrare un preventivo è lavoro degli interni: gli altri tornano all'elenco.
    if (!interno) notFound();
    const imprese = await impreseOpzioni(utente, c.id);
    return (
      <>
        <TestaParte aperto={aperto} parte="preventivi" titolo="Nuovo preventivo" />
        <div className={stili.pagina}>
          <MessaggioFlash parametri={parametri} />
          {imprese.length === 0 ? (
            <Avviso tipo="attenzione" titolo="Nessuna impresa in rubrica" azioni={<Pulsante href="/rubrica">Apri la rubrica</Pulsante>}>
              Aggiungi l&apos;impresa in rubrica, con la categoria «impresa» o «impiantista», poi torna qui.
            </Avviso>
          ) : null}
          <ModuloPreventivo
            cantiereId={c.id}
            imprese={imprese.map((k) => ({ valore: k.id, etichetta: k.nome }))}
            iniziali={{ stato: "ricevuto", data: oggi() }}
            annulla={elenco}
          />
        </div>
      </>
    );
  }

  const pid = idDallIndirizzo(preventivoId);
  const [p, voci, computo, imprese] = await Promise.all([
    leggiPreventivo(utente, c.id, pid),
    vociPreventivi(utente, c.id, pid),
    interno ? computoDi(utente, c.id) : Promise.resolve([]),
    interno ? impreseOpzioni(utente, c.id) : Promise.resolve([]),
  ]);
  if (!p) notFound();
  const titolo = `${p.impresa_nome ?? "Impresa"}${p.numero ? `, preventivo n. ${p.numero}` : ""}`;
  const differenza = centesimi(p.importo - p.somma_voci);

  // Le righe del modulo: una per voce del computo (con il prezzo dell'impresa, se c'è), poi le
  // voci del preventivo fuori dal computo.
  const usate = new Set<string>();
  const righe: RigaPreventivoIniziale[] = [];
  for (const voce of computo) {
    const sua = voci.find((v) => v.computo_voce_id === voce.id && !usate.has(v.id));
    if (sua) usate.add(sua.id);
    righe.push(
      sua
        ? riga(sua, voce.id, voce.categoria)
        : {
            computoVoceId: voce.id,
            categoria: voce.categoria,
            descrizione: voce.descrizione,
            unitaMisura: voce.unita_misura,
            quantita: inCampo(voce.quantita),
            prezzoUnitario: "",
            importo: "",
          },
    );
  }
  for (const v of voci) if (!usate.has(v.id)) righe.push(riga(v, undefined));

  return (
    <>
      <TestaParte
        aperto={aperto}
        parte="preventivi"
        titolo={titolo}
        sottotitolo={<Stato nome={NOMI_STATI_PREVENTIVO[p.stato]} />}
        azioni={
          interno ? (
            <Conferma
              id="elimina-preventivo"
              titolo="Eliminare il preventivo?"
              descrizione="Si tolgono il preventivo e le sue voci. I prezzi già registrati nel prezziario restano, con la loro data."
              apri={{ etichetta: "Elimina", variante: "secondario" }}
              conferma="Elimina il preventivo"
              azione={eliminaPreventivoAzione}
              campi={{ cantiereId: c.id, preventivoId: p.id }}
            />
          ) : undefined
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <ElencoDati colonne={2}>
          <Dato termine="Impresa">{p.impresa_nome ?? <Assente />}</Dato>
          <Dato termine="Data">
            <Data valore={p.data} />
          </Dato>
          <Dato termine="Totale dichiarato (IVA esclusa)" numero>
            {p.stato === "richiesto" && p.importo === 0 ? <Assente /> : <Importo valore={p.importo} />}
          </Dato>
          <Dato termine="Somma delle voci" numero nota={p.voci > 0 && differenza !== 0 ? "Diversa dal totale: sconti o voci non dettagliate." : undefined}>
            {p.voci === 0 ? <Assente /> : <Importo valore={p.somma_voci} />}
          </Dato>
          <Dato termine="Voci">{p.voci}</Dato>
          <Dato termine="Visibile al cliente">{p.visibile_cliente ? "Sì" : "No"}</Dato>
          {p.note ? (
            <Dato termine="Note" largo>
              {p.note}
            </Dato>
          ) : null}
        </ElencoDati>

        {interno ? (
          <div className={stili.comandiScheda}>
            {CAMBI[p.stato].map((cambio) => (
              <form key={cambio.stato} action={statoPreventivoAzione}>
                <input type="hidden" name="cantiereId" value={c.id} />
                <input type="hidden" name="preventivoId" value={p.id} />
                <input type="hidden" name="stato" value={cambio.stato} />
                <Pulsante type="submit" variante={cambio.stato === "scelto" ? "principale" : "secondario"} pieno>
                  {cambio.etichetta}
                </Pulsante>
              </form>
            ))}
            {p.voci > 0 ? (
              <form action={registraPrezziPreventivoAzione}>
                <input type="hidden" name="cantiereId" value={c.id} />
                <input type="hidden" name="preventivoId" value={p.id} />
                <Pulsante type="submit" variante="secondario" icona="carica" pieno>
                  {p.prezzi_registrati > 0 ? "Registra di nuovo i prezzi" : "Registra i prezzi nel prezziario"}
                </Pulsante>
              </form>
            ) : null}
          </div>
        ) : null}

        <Sezione
          titolo="Voci del preventivo"
          descrizione={interno ? "Una riga per voce del computo, più quelle che l'impresa aggiunge. Prezzi IVA esclusa." : "Prezzi IVA esclusa."}
        >
          {interno ? (
            <ModuloVociPreventivo cantiereId={c.id} preventivoId={p.id} righe={righe} dichiarato={p.importo} annulla={elenco} />
          ) : (
            <Tabella
              didascalia="Voci del preventivo"
              colonne={COLONNE_VOCI}
              righe={voci}
              chiave={(v) => v.id}
              totali={{ importo: <Importo valore={p.somma_voci} /> }}
              etichettaTotali="Somma delle voci"
              vuoto={
                <Vuoto titolo="Nessuna voce" compatto livello={3}>
                  Il preventivo ha solo il totale.
                </Vuoto>
              }
            />
          )}
        </Sezione>

        {interno ? (
          <Sezione titolo="Dati del preventivo">
            <ModuloPreventivo
              cantiereId={c.id}
              preventivoId={p.id}
              imprese={imprese.map((k) => ({ valore: k.id, etichetta: k.nome }))}
              iniziali={{
                impresaId: p.impresa_id,
                numero: p.numero ?? "",
                data: p.data ?? "",
                stato: p.stato,
                importo: inCampo(p.importo),
                visibileCliente: p.visibile_cliente ? "1" : "",
                note: p.note ?? "",
              }}
              annulla={elenco}
            />
          </Sezione>
        ) : null}
        <Consulente />
      </div>
    </>
  );
}
