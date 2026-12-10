// Una voce del registro attività: chi, quando, da dove, su quale riga, e i valori campo per campo
// (prima e dopo per una modifica; i valori inseriti, quelli cancellati o i dettagli di un evento).
// In sola lettura. Nomi, recapiti e dati riservati il registro li scrive già come «***» (le colonne
// personali dei trigger; gli altri campi sono in chiaro); le chiavi di altre schede (persona,
// contatto, immobile) diventano collegamenti.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatoDataOra } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { voceRegistro, type DettaglioRegistro } from "@/server/moduli/impostazioni";
import { eRuolo, NOMI_RUOLI } from "@/server/ruoli";
import {
  Assente,
  Data,
  Dato,
  ElencoDati,
  IntestazionePagina,
  Pila,
  Pulsante,
  Sezione,
  Tabella,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../../../_parti/NomeImmobile";
import {
  campiDelRegistro,
  collegamentoDettaglio,
  cosaESuccesso,
  eStruttura,
  NOMI_CANALI,
  nomeEvento,
  nomeTabella,
  testoValore,
  type CampoRegistro,
} from "../../_parti/valori";
import stili from "../../impostazioni.module.css";

export const metadata: Metadata = { title: "Voce del registro" };

const ID = /^\d{1,18}$/;

function Valore({ campo, valore, eAdmin }: { campo: string; valore: unknown; eAdmin: boolean }) {
  if (valore === undefined || valore === null || valore === "") return <Assente />;
  const testo = testoValore(valore);
  if (eStruttura(valore)) return <pre className={stili.blocco}>{testo}</pre>;
  const collegamento = collegamentoDettaglio(campo, valore, eAdmin);
  if (collegamento) return <Link href={collegamento}>{testo}</Link>;
  return <span className={stili.valoreRegistro}>{testo}</span>;
}

function colonne(voce: DettaglioRegistro, eAdmin: boolean): Colonna<CampoRegistro>[] {
  const campo: Colonna<CampoRegistro> = {
    chiave: "campo",
    titolo: voce.azione === "evento" ? "Dettaglio" : "Campo",
    principale: true,
    cella: (c) => (
      <>
        {c.etichetta}
        <span className={stili.descrizione}>{c.campo}</span>
      </>
    ),
  };
  const prima: Colonna<CampoRegistro> = {
    chiave: "prima",
    titolo: voce.azione === "modifica" ? "Prima" : "Valore",
    larghezza: "larga",
    cella: (c) => <Valore campo={c.campo} valore={c.prima} eAdmin={eAdmin} />,
  };
  const dopo: Colonna<CampoRegistro> = {
    chiave: "dopo",
    titolo: voce.azione === "modifica" ? "Dopo" : "Valore",
    larghezza: "larga",
    cella: (c) => <Valore campo={c.campo} valore={c.dopo} eAdmin={eAdmin} />,
  };
  if (voce.azione === "modifica") return [campo, prima, dopo];
  if (voce.azione === "cancellazione") return [campo, prima];
  return [campo, dopo];
}

const TITOLI_CAMPI: Record<DettaglioRegistro["azione"], { titolo: string; descrizione: string }> = {
  modifica: { titolo: "Che cosa è cambiato", descrizione: "Solo i campi cambiati, con il valore di prima e quello di dopo." },
  inserimento: { titolo: "Valori inseriti", descrizione: "La riga com'era appena creata." },
  cancellazione: { titolo: "Valori cancellati", descrizione: "La riga com'era un attimo prima di essere cancellata." },
  evento: { titolo: "Dettagli dell'evento", descrizione: "Quello che il gestionale ha annotato insieme all'evento." },
};

/** La scheda della riga toccata: il codice è il collegamento, come in tutto il gestionale. */
function RigaToccata({ voce }: { voce: DettaglioRegistro }) {
  if (!voce.rigaId) return <Assente />;
  if (voce.tipoRiga === "bene" && voce.codiceRiga && voce.nomeRiga) {
    return <NomeImmobile beneId={voce.rigaId} codice={voce.codiceRiga} nome={voce.nomeRiga} />;
  }
  if ((voce.tipoRiga === "operazione" || voce.tipoRiga === "cantiere") && voce.codiceRiga) {
    const base = voce.tipoRiga === "operazione" ? "/operazioni" : "/cantieri";
    return (
      <>
        <Link href={`${base}/${voce.rigaId}`}>{voce.codiceRiga}</Link>
        {voce.nomeRiga ? <span className={stili.descrizione}>{voce.nomeRiga}</span> : null}
      </>
    );
  }
  if (voce.tipoRiga === "contatto" && voce.nomeRiga) return <Link href={`/rubrica/${voce.rigaId}`}>{voce.nomeRiga}</Link>;
  return (
    <>
      <span className={stili.codiceRiga}>{voce.rigaId}</span>
      <span className={stili.descrizione}>La riga non c&apos;è più o non ha una scheda.</span>
    </>
  );
}

export default async function PaginaVoceRegistro({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const voce = ID.test(id) ? await voceRegistro(utente, id) : null;
  if (!voce) notFound();

  const campi = campiDelRegistro(voce.prima, voce.dopo);
  const chi = voce.chi ?? (voce.utenteId ? "Persona non più presente" : "Sistema");
  const testi = TITOLI_CAMPI[voce.azione];
  const storiaRiga = voce.rigaId ? `/impostazioni/registro?tabella=${voce.tabella}&riga=${encodeURIComponent(voce.rigaId)}` : null;

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Registro attività", href: "/impostazioni/registro" }]}
        sopratitolo={`Voce n. ${voce.id}`}
        titolo={cosaESuccesso(voce)}
        sottotitolo={`${formatoDataOra(voce.quando)} · ${chi} · ${NOMI_CANALI[voce.canale] ?? voce.canale}`}
        azioni={
          <>
            {storiaRiga ? (
              <Pulsante href={storiaRiga} variante="secondario">
                Storia di questa riga
              </Pulsante>
            ) : null}
            {voce.utenteId ? (
              <Pulsante href={`/impostazioni/registro?persona=${voce.utenteId}`} variante="secondario">
                Altre voci di {chi}
              </Pulsante>
            ) : null}
          </>
        }
      />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        <Sezione titolo="La voce">
          <ElencoDati colonne={2}>
            <Dato termine="Quando">
              <Data valore={voce.quando} formato="data-ora" />
            </Dato>
            <Dato termine="Chi">
              {voce.utenteId && voce.chi && utente.eAdmin ? <Link href={`/impostazioni/utenti/${voce.utenteId}`}>{voce.chi}</Link> : chi}
              {voce.ruolo && eRuolo(voce.ruolo) ? <span className={stili.descrizione}>{NOMI_RUOLI[voce.ruolo]}</span> : null}
            </Dato>
            <Dato termine="Canale">{NOMI_CANALI[voce.canale] ?? voce.canale}</Dato>
            <Dato termine="Che cosa">{voce.azione === "evento" ? nomeEvento(voce.evento) : cosaESuccesso(voce)}</Dato>
            <Dato termine="Tabella">
              {nomeTabella(voce.tabella)}
              <span className={stili.descrizione}>{voce.tabella}</span>
            </Dato>
            <Dato termine="Riga">
              <RigaToccata voce={voce} />
            </Dato>
          </ElencoDati>
        </Sezione>

        <Sezione titolo={testi.titolo} descrizione={testi.descrizione}>
          <Tabella
            didascalia={`${testi.titolo}, voce n. ${voce.id}`}
            colonne={colonne(voce, utente.eAdmin)}
            righe={campi}
            chiave={(c) => c.campo}
            vuoto={<Vuoto titolo="Nessun dettaglio" compatto livello={3} />}
          />
          <p className={stili.nota}>
            «Nascosto (dato personale)»: il registro non tiene in chiaro nomi, recapiti, indirizzi, note e dati riservati delle persone. Gli altri
            campi li tiene come sono.
          </p>
        </Sezione>

        <Sezione
          titolo="Integrità"
          descrizione="Ogni voce porta l'impronta SHA-256 del suo contenuto e della voce precedente: una modifica fatta fuori dal gestionale rompe la catena."
        >
          <pre className={stili.codiceRiga}>{voce.impronta}</pre>
          <p className={stili.nota}>
            La voce non si modifica e non si cancella, nemmeno dall&apos;amministratore.{" "}
            {utente.eAdmin ? "La verifica di tutta la catena parte da «Verifica integrità» nell'elenco." : "La verifica di tutta la catena la fa l'amministratore."}
          </p>
        </Sezione>
      </Pila>
    </>
  );
}
