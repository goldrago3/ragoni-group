// La scheda di una scadenza scritta a mano: quando, che cosa, quanto, che cosa riguarda (col codice
// che porta alla sua scheda), le note; e i comandi: segnarla fatta, annullarla, riaprirla,
// correggerla (?modifica=1), eliminarla (con conferma). In fondo lo storico delle modifiche.
// Le altre voci dello scadenzario (fatture, aste, rate) hanno la scheda della loro cosa.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { scelteScadenza, schedaScadenza, type SchedaScadenza } from "@/server/moduli/fatture";
import {
  Assente,
  Avviso,
  Data,
  DataRelativa,
  Dato,
  Dialogo,
  ElencoDati,
  EtichettaStato,
  Importo,
  IntestazionePagina,
  parametro,
  Pulsante,
  Sezione,
  type Parametri,
  type Tono,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../../_parti/NomeImmobile";
import { Storico } from "../../_parti/Storico";
import { legameAttuale, opzioniLegami, opzioniTipi, valoriDaScheda } from "../_lib/opzioni";
import { eliminaScadenzaAzione, statoScadenzaAzione } from "../azioni";
import { ModuloScadenza } from "../ModuloScadenza";
import { NOMI_STATI_SCADENZA, NOMI_TIPI_SCADENZARIO, type StatoScadenza } from "../tipi";
import stili from "../scadenze.module.css";

export const metadata: Metadata = { title: "Scadenza" };

const BRICIOLE = [{ etichetta: "Documenti" }, { etichetta: "Scadenzario", href: "/scadenze" }];

const TONI_STATI: Record<StatoScadenza, Tono> = { aperta: "attenzione", fatta: "positivo", annullata: "spento" };

/** I nomi dei campi nello storico. */
const NOMI_STORICO: Readonly<Record<string, string>> = {
  titolo: "Che cosa",
  data: "Data",
  tipo: "Tipo",
  importo: "Importo",
  stato: "Stato",
  note: "Note",
  bene_id: "Immobile",
  operazione_id: "Operazione",
  cantiere_id: "Cantiere",
};

export default async function PaginaScadenza({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const [{ id }, parametri] = await Promise.all([params, searchParams]);
  const s = await schedaScadenza(utente, id);
  if (!s) notFound();
  const indirizzo = `/scadenze/${s.id}`;

  if (parametro(parametri, "modifica") === "1") {
    const legami = opzioniLegami(await scelteScadenza(utente), legameAttuale(s));
    return (
      <>
        <IntestazionePagina titolo={`Correggi: ${s.titolo}`} sopratitolo="Scadenza" briciole={[...BRICIOLE, { etichetta: s.titolo, href: indirizzo }]} />
        <div className={stili.pagina}>
          <MessaggioFlash parametri={parametri} />
          <ModuloScadenza valori={valoriDaScheda(s)} tipi={opzioniTipi()} legami={legami} annulla={indirizzo} />
        </div>
      </>
    );
  }

  const oggi = dataIso(adesso());
  const aperta = s.stato === "aperta";
  const scaduta = aperta && s.data < oggi;

  return (
    <>
      <IntestazionePagina
        titolo={s.titolo}
        sopratitolo={`Scadenza · ${NOMI_TIPI_SCADENZARIO[s.tipo] ?? "Altro"}`}
        briciole={BRICIOLE}
        azioni={
          <Pulsante href={`${indirizzo}?modifica=1`} variante="secondario" icona="matita">
            Correggi
          </Pulsante>
        }
        azionePrincipale={
          aperta ? (
            <CambiaStato scadenza={s.id} stato="fatta" etichetta="Segna fatta" />
          ) : (
            <CambiaStato scadenza={s.id} stato="aperta" etichetta="Riapri" variante="secondario" />
          )
        }
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {scaduta ? (
          <Avviso tipo="errore" titolo="Scaduta">
            La data è passata e la scadenza è ancora aperta. Se è già fatta, tocca «Segna fatta»: esce dallo scadenzario.
          </Avviso>
        ) : null}
        {!aperta ? (
          <Avviso tipo="info" titolo={s.stato === "fatta" ? "Fatta" : "Annullata"}>
            Non compare più nello scadenzario. Con «Riapri» ci torna.
          </Avviso>
        ) : null}

        <ElencoDati colonne={2} etichetta="Dati della scadenza">
          <Dato termine="Data">{aperta ? <DataRelativa valore={s.data} tipo="scadenza" /> : <Data valore={s.data} formato="estesa" />}</Dato>
          <Dato termine="Stato">
            <EtichettaStato tono={TONI_STATI[s.stato]}>{NOMI_STATI_SCADENZA[s.stato]}</EtichettaStato>
          </Dato>
          <Dato termine="Tipo">{NOMI_TIPI_SCADENZARIO[s.tipo] ?? "Altro"}</Dato>
          <Dato termine="Importo" numero>
            {s.importo === null ? <Assente /> : <Importo valore={s.importo} />}
          </Dato>
          <Dato termine="Riguarda" largo>
            <Riguarda s={s} />
          </Dato>
          <Dato termine="Note" largo>
            {s.note ? <p className={stili.testo}>{s.note}</p> : <Assente />}
          </Dato>
          <Dato termine="Aggiunta il">
            <Data valore={s.creato_il} formato="data-ora" />
          </Dato>
        </ElencoDati>

        <Sezione titolo="Altre azioni" descrizione="«Annulla» la toglie dallo scadenzario ma la tiene; «Elimina» la cancella del tutto.">
          <div className={stili.comandi}>
            {aperta ? <CambiaStato scadenza={s.id} stato="annullata" etichetta="Annulla la scadenza" variante="secondario" /> : null}
            <Dialogo
              titolo={`Eliminare «${s.titolo}»?`}
              apri={{ etichetta: "Elimina", variante: "pericolo" }}
              descrizione="Sparisce dallo scadenzario e da questa scheda; resta solo nel registro delle modifiche. Se è già fatta, meglio «Segna fatta»."
              azioni={
                <Pulsante type="submit" form="elimina-scadenza" variante="pericolo">
                  Elimina definitivamente
                </Pulsante>
              }
            >
              <form id="elimina-scadenza" action={eliminaScadenzaAzione}>
                <input type="hidden" name="scadenza" value={s.id} />
              </form>
            </Dialogo>
          </div>
        </Sezione>

        <Storico utente={utente} tabella="scadenze" rigaId={s.id} nomi={NOMI_STORICO} />
      </div>
    </>
  );
}

/** Un comando di stato: un modulo con un pulsante (funziona anche senza JavaScript). */
function CambiaStato({
  scadenza,
  stato,
  etichetta,
  variante,
}: {
  scadenza: string;
  stato: StatoScadenza;
  etichetta: string;
  variante?: "secondario";
}) {
  return (
    <form action={statoScadenzaAzione}>
      <input type="hidden" name="scadenza" value={scadenza} />
      <input type="hidden" name="stato" value={stato} />
      <input type="hidden" name="ritorno" value="scheda" />
      <Pulsante type="submit" variante={variante}>
        {etichetta}
      </Pulsante>
    </form>
  );
}

/** Che cosa riguarda: il codice porta alla scheda, il nome accanto. */
function Riguarda({ s }: { s: SchedaScadenza }) {
  const voci = [
    s.operazione_id ? (
      <span key="operazione">
        <Link href={`/operazioni/${s.operazione_id}`} className={stili.codice}>
          {s.operazione_codice}
        </Link>{" "}
        <span className={stili.sotto}>{s.operazione_nome}</span>
      </span>
    ) : null,
    s.cantiere_id ? (
      <span key="cantiere">
        <Link href={`/cantieri/${s.cantiere_id}`} className={stili.codice}>
          {s.cantiere_codice}
        </Link>{" "}
        <span className={stili.sotto}>{s.cantiere_nome}</span>
      </span>
    ) : null,
    s.bene_id ? <NomeImmobile key="bene" beneId={s.bene_id} codice={s.bene_codice ?? ""} nome={s.bene_nome ?? ""} /> : null,
  ].filter(Boolean);
  if (voci.length === 0) return <Assente />;
  return <span className={stili.legame}>{voci}</span>;
}
