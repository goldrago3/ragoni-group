// Impostazioni › Registro attività: chi ha cambiato che cosa, quando e da dove (web, Claude, sistema),
// dalla voce più recente. In sola lettura: il database non lascia modificare né cancellare niente,
// nemmeno all'amministratore. Filtri e pagina stanno nell'indirizzo, così una vista si salva e si
// manda a un socio; «Verifica integrità» (solo l'amministratore) ricalcola la catena delle impronte.
// L'amministratore ha anche un filtro rapido per le richieste dei propri dati dall'area riservata,
// che vanno evase entro 30 giorni.
import type { Metadata } from "next";
import { eDataIso } from "@/conti";
import { richiediInterno } from "@/server/contesto";
import {
  AZIONI_REGISTRO,
  CANALI_REGISTRO,
  cercaRegistro,
  personeDelRegistro,
  tabelleDelRegistro,
  type FiltriRegistro,
  type VoceRegistro,
} from "@/server/moduli/impostazioni";
import { eRuolo, NOMI_RUOLI } from "@/server/ruoli";
import {
  Assente,
  Avviso,
  CampoData,
  conParametri,
  Data,
  Filtri,
  IntestazionePagina,
  Numero,
  Paginazione,
  paginaDa,
  parametro,
  parametroTra,
  Pulsante,
  Selezione,
  Tabella,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { PulsanteAttesa } from "../_parti/PulsanteAttesa";
import { RichiesteDati } from "../_parti/RichiesteDati";
import { SchedeImpostazioni } from "../_parti/SchedeImpostazioni";
import { cosaESuccesso, NOMI_AZIONI, NOMI_CANALI, NOMI_EVENTI, nomeEvento, nomeTabella } from "../_parti/valori";
import { verificaRegistroAzione } from "./azioni";
import stili from "../impostazioni.module.css";

export const metadata: Metadata = { title: "Registro attività" };

const PERCORSO = "/impostazioni/registro";
const PER_PAGINA = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABELLA = /^[a-z_]{1,63}$/;
const RIGA = /^[0-9A-Za-z_-]{1,64}$/;
const EVENTI = Object.keys(NOMI_EVENTI);

/** La riga toccata, come si legge: «ML-031 · Città Esempio - Via delle Prove 1», o il nome della persona. */
function rigaLeggibile(v: VoceRegistro): string | null {
  if (v.codiceRiga && v.nomeRiga) return `${v.codiceRiga} · ${v.nomeRiga}`;
  return v.nomeRiga;
}

function chiLeggibile(v: VoceRegistro): string {
  if (v.chi) return v.chi;
  return v.utenteId ? "Persona non più presente" : "Sistema";
}

// Tutta la riga porta al dettaglio: il codice dell'immobile qui è testo, il collegamento alla
// scheda sta nel dettaglio (un link per riga).
const COLONNE: Colonna<VoceRegistro>[] = [
  {
    chiave: "cosa",
    titolo: "Che cosa",
    principale: true,
    larghezza: "larga",
    cella: (v) => {
      const riga = rigaLeggibile(v);
      return (
        <>
          {cosaESuccesso(v)}
          {riga ? <span className={stili.descrizione}>{riga}</span> : null}
        </>
      );
    },
  },
  { chiave: "quando", titolo: "Quando", larghezza: "stretta", cella: (v) => <Data valore={v.quando} formato="data-ora" /> },
  {
    chiave: "chi",
    titolo: "Chi",
    cella: (v) => (
      <>
        {chiLeggibile(v)}
        {v.ruolo && eRuolo(v.ruolo) ? <span className={stili.descrizione}>{NOMI_RUOLI[v.ruolo]}</span> : null}
      </>
    ),
  },
  { chiave: "canale", titolo: "Canale", larghezza: "stretta", cella: (v) => NOMI_CANALI[v.canale] ?? v.canale },
  {
    chiave: "campi",
    titolo: "Campi cambiati",
    tipo: "numero",
    telefono: "nascondi",
    cella: (v) => (v.campiCambiati === null ? <Assente /> : <Numero valore={v.campiCambiati} />),
  },
];

export default async function PaginaRegistro({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;

  const tabellaChiesta = parametro(parametri, "tabella");
  const personaChiesta = parametro(parametri, "persona");
  const rigaChiesta = parametro(parametri, "riga");
  const daChiesto = parametro(parametri, "da");
  const aChiesto = parametro(parametri, "a");
  const filtri: FiltriRegistro = {
    tabella: tabellaChiesta && TABELLA.test(tabellaChiesta) ? tabellaChiesta : undefined,
    utenteId: personaChiesta && UUID.test(personaChiesta) ? personaChiesta : undefined,
    canale: parametroTra(parametri, "canale", CANALI_REGISTRO),
    azione: parametroTra(parametri, "azione", AZIONI_REGISTRO),
    evento: parametroTra(parametri, "evento", EVENTI),
    rigaId: rigaChiesta && RIGA.test(rigaChiesta) ? rigaChiesta : undefined,
    // Una data che non esiste (2026-02-31) si ignora come gli altri filtri malformati.
    da: eDataIso(daChiesto) ? daChiesto : undefined,
    a: eDataIso(aChiesto) ? aChiesto : undefined,
  };
  const pagina = paginaDa(parametri);

  const [{ voci, totale }, tabelle, persone] = await Promise.all([
    cercaRegistro(utente, filtri, pagina, PER_PAGINA),
    tabelleDelRegistro(utente),
    personeDelRegistro(utente),
  ]);

  const questa = conParametri(PERCORSO, parametri, {});
  const senza = (nomi: string[]) => conParametri(PERCORSO, parametri, Object.fromEntries([...nomi, "pagina"].map((n) => [n, null])));
  const attivi: FiltroAttivo[] = [];
  if (filtri.tabella) attivi.push({ etichetta: `Tabella: ${nomeTabella(filtri.tabella)}`, rimuovi: senza(["tabella", "riga"]) });
  if (filtri.rigaId) attivi.push({ etichetta: "Una riga sola", rimuovi: senza(["riga"]) });
  if (filtri.utenteId) {
    const nome = persone.find((p) => p.id === filtri.utenteId)?.nome ?? "persona scelta";
    attivi.push({ etichetta: `Persona: ${nome}`, rimuovi: senza(["persona"]) });
  }
  if (filtri.canale) attivi.push({ etichetta: `Canale: ${NOMI_CANALI[filtri.canale] ?? filtri.canale}`, rimuovi: senza(["canale"]) });
  if (filtri.azione) attivi.push({ etichetta: `Azione: ${NOMI_AZIONI[filtri.azione] ?? filtri.azione}`, rimuovi: senza(["azione"]) });
  if (filtri.evento) attivi.push({ etichetta: `Evento: ${nomeEvento(filtri.evento)}`, rimuovi: senza(["evento"]) });
  if (filtri.da) attivi.push({ etichetta: `Dal ${filtri.da.split("-").reverse().join("/")}`, rimuovi: senza(["da"]) });
  if (filtri.a) attivi.push({ etichetta: `Al ${filtri.a.split("-").reverse().join("/")}`, rimuovi: senza(["a"]) });
  const conFiltri = attivi.length > 0;
  const dateRovesciate = filtri.da !== undefined && filtri.a !== undefined && filtri.da > filtri.a;

  return (
    <>
      <IntestazionePagina
        titolo="Registro attività"
        sottotitolo="Ogni modifica ai dati e ogni evento (accessi, token, esportazioni): chi, quando, da dove, con i valori prima e dopo."
        azionePrincipale={
          utente.eAdmin ? (
            <form action={verificaRegistroAzione}>
              <input type="hidden" name="torna" value={questa} />
              <PulsanteAttesa inAttesa="Verifica in corso…" icona="cerca">
                Verifica integrità
              </PulsanteAttesa>
            </form>
          ) : undefined
        }
      >
        <SchedeImpostazioni attiva={PERCORSO} eAdmin={utente.eAdmin} />
      </IntestazionePagina>
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <RichiesteDati eAdmin={utente.eAdmin} evento={filtri.evento} percorso={PERCORSO} />
        <Filtri
          azione={PERCORSO}
          etichetta="Filtra il registro"
          attivi={attivi}
          azzera={PERCORSO}
          conservati={{ riga: filtri.rigaId }}
          risultati={`${totale} ${totale === 1 ? "voce" : "voci"}`}
        >
          <Selezione
            nome="tabella"
            etichetta="Che cosa"
            defaultValue={filtri.tabella ?? ""}
            vuota="Tutte le tabelle"
            opzioni={tabelle
              .map((t) => ({ valore: t, etichetta: nomeTabella(t) }))
              .sort((x, y) => x.etichetta.localeCompare(y.etichetta, "it"))}
          />
          <Selezione
            nome="persona"
            etichetta="Persona"
            defaultValue={filtri.utenteId ?? ""}
            vuota="Tutte le persone"
            opzioni={persone.map((p) => ({ valore: p.id, etichetta: p.nome }))}
          />
          <Selezione
            nome="canale"
            etichetta="Canale"
            defaultValue={filtri.canale ?? ""}
            vuota="Tutti i canali"
            opzioni={CANALI_REGISTRO.map((c) => ({ valore: c, etichetta: NOMI_CANALI[c] ?? c }))}
          />
          <Selezione
            nome="azione"
            etichetta="Azione"
            defaultValue={filtri.azione ?? ""}
            vuota="Tutte le azioni"
            opzioni={AZIONI_REGISTRO.map((a) => ({ valore: a, etichetta: NOMI_AZIONI[a] ?? a }))}
          />
          <Selezione
            nome="evento"
            etichetta="Evento"
            defaultValue={filtri.evento ?? ""}
            vuota="Tutti gli eventi"
            opzioni={EVENTI.map((e) => ({ valore: e, etichetta: nomeEvento(e) })).sort((x, y) => x.etichetta.localeCompare(y.etichetta, "it"))}
          />
          <CampoData nome="da" etichetta="Dal giorno" defaultValue={filtri.da ?? ""} />
          <CampoData nome="a" etichetta="Al giorno" defaultValue={filtri.a ?? ""} />
        </Filtri>
        {dateRovesciate ? (
          <Avviso tipo="attenzione" titolo="Periodo rovesciato">
            Il giorno di inizio viene dopo quello di fine: nessuna voce può stare nel mezzo. Correggi le date.
          </Avviso>
        ) : null}
        <Tabella
          didascalia={`Registro attività, pagina ${pagina}, dalla voce più recente`}
          colonne={COLONNE}
          righe={voci}
          chiave={(v) => v.id}
          collegamento={(v) => `${PERCORSO}/${v.id}`}
          vuoto={
            conFiltri ? (
              <Vuoto
                titolo="Nessuna voce con questi filtri"
                azione={
                  <Pulsante href={PERCORSO} variante="secondario">
                    Azzera i filtri
                  </Pulsante>
                }
              />
            ) : (
              <Vuoto titolo="Il registro è ancora vuoto">Le voci compaiono da sole, a ogni modifica e a ogni accesso.</Vuoto>
            )
          }
        />
        <Paginazione pagina={pagina} totale={totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["voce", "voci"]} />
        <p className={stili.nota}>
          In sola lettura: nessuno può modificare o cancellare una voce, nemmeno l&apos;amministratore (lo impedisce il database). Ogni voce porta
          l&apos;impronta della precedente, così un&apos;alterazione fatta fuori dal gestionale si scopre.{" "}
          {utente.eAdmin ? "«Verifica integrità» ricalcola tutta la catena." : "La verifica dell'integrità la fa l'amministratore."} Nomi, recapiti,
          azienda e ruolo, indirizzi, note e dati cifrati delle persone compaiono come «nascosto»; gli altri campi restano leggibili, anche dopo una
          cancellazione.
        </p>
      </div>
    </>
  );
}
