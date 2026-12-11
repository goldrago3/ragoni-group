// L'archivio dei documenti: tutti i documenti in un posto, per immobile, operazione, cantiere,
// persona, tipo, data e visibilità, con la ricerca a parole o per codice («CA-001»). Filtri, ordine
// e pagina sono nell'indirizzo (GET): la vista si salva e si manda. Da qui si carica un documento
// scegliendo prima che cosa riguarda (?carica=1, poi ?legame=cantiere:<id>), con lo stesso modulo
// delle schede. L'amministratore, dall'archivio filtrato su una persona, può togliere insieme i suoi
// documenti (?elimina=1), per esempio quando chiede la cancellazione dei suoi dati.
// I collaboratori vedono solo i documenti dei loro cantieri segnati per loro (policy del database);
// i documenti d'identità li vede solo l'amministratore.
import type { Metadata } from "next";
import Link from "next/link";
import { richiediUtente } from "@/server/contesto";
import { NOMI_TIPI_DOCUMENTO, TIPI_DOCUMENTO } from "@/server/documenti";
import {
  elencoDocumenti,
  MASSIMO_ELIMINABILI,
  opzioniArchivio,
  ORDINI_ARCHIVIO,
  scelteCaricamento,
  VISIBILITA_ARCHIVIO,
  type OrdineArchivio,
  type RigaArchivio,
  type VoceLegame,
} from "@/server/moduli/archivio-documenti";
import { eInterno } from "@/server/ruoli";
import {
  Avviso,
  CampoData,
  Casella,
  conParametri,
  Data,
  Dialogo,
  Filtri,
  IntestazionePagina,
  leggiOrdinamento,
  MenuOrdina,
  Paginazione,
  paginaDa,
  parametro,
  parametroTra,
  Pulsante,
  Riquadro,
  Selezione,
  Tabella,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type GruppoOpzioni,
  type Opzione,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { ModuloDocumento } from "../_parti/documenti/ModuloDocumento";
import { eliminaDocumentiAzione } from "./_archivio/azioni";
import { Legami, Visibilita } from "./_archivio/parti";
import {
  daConservare,
  dataValida,
  idValido,
  leggiLegameDocumento,
  NOMI_VISIBILITA,
  PER_PAGINA_ARCHIVIO,
  PERCORSO_ARCHIVIO,
  pesoFile,
  RUOLI_ARCHIVIO,
  type PrefissoLegame,
} from "./_archivio/tipi";
import stili from "./_archivio/archivio.module.css";

export const metadata: Metadata = { title: "Archivio documenti" };

const CHIAVI_ORDINE = Object.keys(ORDINI_ARCHIVIO) as OrdineArchivio[];
const FILTRI = ["q", "tipo", "immobile", "operazione", "cantiere", "persona", "visibilita", "dal", "al"] as const;

/** «CA-001 · Via delle Prove 1»: come si legge una cosa nelle tendine. */
function nomeVoce(v: Pick<VoceLegame, "codice" | "nome">): string {
  return v.codice ? `${v.codice} · ${v.nome}` : v.nome;
}

function conConteggio(voci: readonly VoceLegame[]): Opzione[] {
  return voci.map((v) => ({ valore: v.id, etichetta: `${nomeVoce(v)} (${v.documenti})` }));
}

export default async function PaginaArchivio({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_ARCHIVIO });
  const parametri = await searchParams;
  const interno = eInterno(utente.ruolo);

  // Filtri dall'indirizzo: solo valori permessi, il resto si ignora. Il collaboratore filtra per
  // tipo, cantiere e data: immobili, operazioni e rubrica non sono suoi.
  const testo = parametro(parametri, "q")?.slice(0, 200);
  const tipo = parametroTra(parametri, "tipo", TIPI_DOCUMENTO);
  const beneId = interno ? idValido(parametro(parametri, "immobile")) : undefined;
  const operazioneId = interno ? idValido(parametro(parametri, "operazione")) : undefined;
  const cantiereId = idValido(parametro(parametri, "cantiere"));
  const contattoId = interno ? idValido(parametro(parametri, "persona")) : undefined;
  const visibilita = interno ? parametroTra(parametri, "visibilita", VISIBILITA_ARCHIVIO) : undefined;
  const dal = dataValida(parametro(parametri, "dal"));
  const al = dataValida(parametro(parametri, "al"));
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO_ARCHIVIO, consentite: CHIAVI_ORDINE, predefinito: { chiave: "data", verso: "desc" } });
  const ordina: OrdineArchivio = CHIAVI_ORDINE.find((c) => c === ordinamento.chiave) ?? "data";
  const pagina = paginaDa(parametri);
  const carica = parametro(parametri, "carica") === "1";
  const elimina = utente.eAdmin && contattoId !== undefined && parametro(parametri, "elimina") === "1";

  const filtri = { testo, tipo, beneId, operazioneId, cantiereId, contattoId, visibilita, dal, al };
  const [elenco, opzioni, scelte, daEliminare] = await Promise.all([
    elencoDocumenti(utente, { ...filtri, ordina, verso: ordinamento.verso, pagina, perPagina: PER_PAGINA_ARCHIVIO }),
    opzioniArchivio(utente),
    carica ? scelteCaricamento(utente) : null,
    elimina ? elencoDocumenti(utente, { contattoId, ordina: "data", verso: "desc", pagina: 1, perPagina: 200 }) : null,
  ]);

  // I nomi dei filtri attivi, dalle stesse opzioni delle tendine.
  const trova = (voci: readonly VoceLegame[], id: string | undefined) => (id ? voci.find((v) => v.id === id) : undefined);
  const bene = trova(opzioni.beni, beneId);
  const operazione = trova(opzioni.operazioni, operazioneId);
  const cantiere = trova(opzioni.cantieri, cantiereId);
  const persona = trova(opzioni.persone, contattoId);
  const togli = (...nomi: string[]) =>
    conParametri(PERCORSO_ARCHIVIO, parametri, { ...Object.fromEntries(nomi.map((n) => [n, null])), pagina: null, elimina: null, esito: null });
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(tipo ? [{ etichetta: `Tipo: ${NOMI_TIPI_DOCUMENTO[tipo]}`, rimuovi: togli("tipo") }] : []),
    ...(beneId ? [{ etichetta: `Immobile: ${bene ? nomeVoce(bene) : "senza documenti"}`, rimuovi: togli("immobile") }] : []),
    ...(operazioneId ? [{ etichetta: `Operazione: ${operazione ? nomeVoce(operazione) : "senza documenti"}`, rimuovi: togli("operazione") }] : []),
    ...(cantiereId ? [{ etichetta: `Cantiere: ${cantiere ? nomeVoce(cantiere) : "senza documenti"}`, rimuovi: togli("cantiere") }] : []),
    ...(contattoId ? [{ etichetta: `Persona: ${persona ? persona.nome : "senza documenti"}`, rimuovi: togli("persona") }] : []),
    ...(visibilita ? [{ etichetta: NOMI_VISIBILITA[visibilita], rimuovi: togli("visibilita") }] : []),
    ...(dal ? [{ etichetta: `Dal ${dal.split("-").reverse().join("/")}`, rimuovi: togli("dal") }] : []),
    ...(al ? [{ etichetta: `Al ${al.split("-").reverse().join("/")}`, rimuovi: togli("al") }] : []),
  ];
  const senzaFiltri = togli(...FILTRI);
  const cosa = elenco.totale === 1 ? "documento" : "documenti";

  // «Carica qui»: il legame più preciso tra i filtri attivi, così il documento finisce dove si guarda.
  const legameDaFiltri = cantiereId
    ? `cantiere:${cantiereId}`
    : operazioneId
      ? `operazione:${operazioneId}`
      : beneId
        ? `bene:${beneId}`
        : contattoId
          ? `persona:${contattoId}`
          : null;
  const indirizzoCarica = conParametri(PERCORSO_ARCHIVIO, parametri, { carica: "1", legame: legameDaFiltri, pagina: null, elimina: null, esito: null });

  const colonne: Colonna<RigaArchivio>[] = [
    {
      chiave: "titolo",
      titolo: "Documento",
      principale: true,
      ordinabile: true,
      primoVerso: "asc",
      cella: (r) => (
        <span className={stili.documento}>
          <span className={stili.documentoTitolo}>{r.titolo}</span>
          <span className={stili.sotto}>
            {r.nome_file} · {pesoFile(r.dimensione)}
          </span>
        </span>
      ),
    },
    { chiave: "tipo", titolo: "Tipo", ordinabile: true, primoVerso: "asc", cella: (r) => NOMI_TIPI_DOCUMENTO[r.tipo] },
    { chiave: "riguarda", titolo: "Riguarda", cella: (r) => <Legami documento={r} interno={interno} /> },
    {
      chiave: "data",
      titolo: "Data",
      ordinabile: true,
      primoVerso: "desc",
      larghezza: "stretta",
      cella: (r) =>
        r.data_documento ? (
          <Data valore={r.data_documento} />
        ) : (
          <span className={stili.documento}>
            <Data valore={r.creato_il} />
            <span className={stili.sotto}>caricato</span>
          </span>
        ),
    },
    ...(interno ? [{ chiave: "visibilita", titolo: "Chi lo vede", telefono: "nascondi", cella: (r) => <Visibilita documento={r} /> } satisfies Colonna<RigaArchivio>] : []),
    {
      chiave: "apri",
      titolo: "File",
      tipo: "azioni",
      cella: (r) => (
        <Link href={`/documenti/${r.id}/apri`} prefetch={false} className={stili.apri} aria-label={`Apri il file di «${r.titolo}»`}>
          Apri
        </Link>
      ),
    },
  ];

  return (
    <>
      <IntestazionePagina
        titolo="Archivio documenti"
        briciole={[{ etichetta: "Documenti" }]}
        sottotitolo={
          interno
            ? "Visure, contratti, perizie, SAL, fatture e foto di immobili, operazioni, cantieri e persone."
            : "I documenti dei cantieri a cui sei assegnato."
        }
        azionePrincipale={
          carica ? null : (
            <Pulsante href={indirizzoCarica} icona="carica">
              Carica un documento
            </Pulsante>
          )
        }
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {carica && scelte ? (
          <Caricamento
            parametri={parametri}
            scelte={scelte}
            legame={parametro(parametri, "legame")}
            interno={interno}
            admin={utente.eAdmin}
            annulla={conParametri(PERCORSO_ARCHIVIO, parametri, { carica: null, legame: null, esito: null })}
          />
        ) : null}

        {elimina && daEliminare && contattoId ? (
          <Cancellazione
            persona={{ id: contattoId, nome: persona?.nome ?? "questa persona" }}
            documenti={daEliminare.righe}
            totale={daEliminare.totale}
            annulla={togli("elimina")}
          />
        ) : null}

        {utente.eAdmin && contattoId && !elimina && elenco.totale > 0 ? (
          <Avviso
            tipo="info"
            titolo={`Documenti di ${persona?.nome ?? "questa persona"}`}
            azioni={
              <Pulsante href={conParametri(PERCORSO_ARCHIVIO, parametri, { elimina: "1", pagina: null, esito: null })} variante="secondario" dimensione="piccolo">
                Scegli quali eliminare
              </Pulsante>
            }
          >
            Se la persona chiede di cancellare i suoi dati, da qui togli insieme i suoi documenti (anche quelli d&apos;identità), dopo una conferma.
          </Avviso>
        ) : null}

        <section aria-labelledby="titolo-archivio">
          <h2 id="titolo-archivio" className="solo-lettori">
            Elenco dei documenti
          </h2>
          <Filtri
            azione={PERCORSO_ARCHIVIO}
            etichetta="Filtra l'archivio"
            ricerca={{
              etichetta: "Cerca nel titolo e nel nome del file, o per codice",
              valore: testo,
              segnaposto: interno ? "Visura, rogito, ML-031, CA-001…" : "SAL, foto, CA-001…",
            }}
            attivi={attivi}
            azzera={senzaFiltri}
            conservati={{ ordina: parametro(parametri, "ordina"), verso: parametro(parametri, "verso") }}
            risultati={`${elenco.totale} ${cosa} · ${pesoFile(elenco.peso)}`}
          >
            <Selezione
              etichetta="Tipo"
              nome="tipo"
              vuota="Tutti"
              defaultValue={tipo ?? ""}
              opzioni={opzioni.tipi.map((t) => ({ valore: t.tipo, etichetta: `${NOMI_TIPI_DOCUMENTO[t.tipo]} (${t.documenti})` }))}
            />
            {interno ? <Selezione etichetta="Immobile" nome="immobile" vuota="Tutti" defaultValue={beneId ?? ""} opzioni={conConteggio(opzioni.beni)} /> : null}
            {interno ? (
              <Selezione etichetta="Operazione" nome="operazione" vuota="Tutte" defaultValue={operazioneId ?? ""} opzioni={conConteggio(opzioni.operazioni)} />
            ) : null}
            <Selezione etichetta="Cantiere" nome="cantiere" vuota="Tutti" defaultValue={cantiereId ?? ""} opzioni={conConteggio(opzioni.cantieri)} />
            {interno ? <Selezione etichetta="Persona" nome="persona" vuota="Tutte" defaultValue={contattoId ?? ""} opzioni={conConteggio(opzioni.persone)} /> : null}
            {interno ? (
              <Selezione
                etichetta="Chi lo vede"
                nome="visibilita"
                vuota="Tutti"
                defaultValue={visibilita ?? ""}
                opzioni={VISIBILITA_ARCHIVIO.map((v) => ({ valore: v, etichetta: NOMI_VISIBILITA[v] }))}
              />
            ) : null}
            <CampoData etichetta="Dal" nome="dal" defaultValue={dal ?? ""} />
            <CampoData etichetta="Al" nome="al" defaultValue={al ?? ""} />
          </Filtri>

          <MenuOrdina
            ordinamento={ordinamento}
            opzioni={[
              { chiave: "data", verso: "desc", etichetta: "Più recenti" },
              { chiave: "data", verso: "asc", etichetta: "Più vecchi" },
              { chiave: "caricato", verso: "desc", etichetta: "Caricati di recente" },
              { chiave: "titolo", verso: "asc", etichetta: "Titolo, dalla A" },
              { chiave: "peso", verso: "desc", etichetta: "Più pesanti" },
            ]}
          />

          <Tabella
            didascalia={`Archivio: ${elenco.totale} ${cosa}, pagina ${pagina}`}
            colonne={colonne}
            righe={elenco.righe}
            chiave={(r) => r.id}
            ordinamento={ordinamento}
            collegamento={(r) => `${PERCORSO_ARCHIVIO}/${r.id}`}
            evidenzia={(r) => (interno && r.tipo === "identita" ? "documento d'identità, solo per l'amministratore" : false)}
            vuoto={
              attivi.length === 0 ? (
                <Vuoto
                  titolo="L'archivio è vuoto"
                  azione={
                    <Pulsante href={indirizzoCarica} icona="carica">
                      Carica il primo documento
                    </Pulsante>
                  }
                >
                  {interno
                    ? "Qui finiscono i documenti caricati dalle schede di immobili, operazioni, cantieri e persone, le foto dei sopralluoghi e i file delle fatture inviate."
                    : "Qui trovi i documenti dei tuoi cantieri: SAL, foto, varianti. Si caricano anche dalla scheda del cantiere."}
                </Vuoto>
              ) : (
                <Vuoto
                  titolo="Nessun documento con questi filtri"
                  azione={
                    <div className={stili.comandi}>
                      <Pulsante href={senzaFiltri} variante="secondario">
                        Azzera filtri
                      </Pulsante>
                      <Pulsante href={indirizzoCarica} variante="filo" icona="carica">
                        Carica un documento
                      </Pulsante>
                    </div>
                  }
                >
                  Prova con una parola sola del titolo, o con il codice dell&apos;immobile o del cantiere.
                </Vuoto>
              )
            }
          />

          <Paginazione
            pagina={pagina}
            totale={elenco.totale}
            perPagina={PER_PAGINA_ARCHIVIO}
            percorso={PERCORSO_ARCHIVIO}
            parametri={parametri}
            cosa={["documento", "documenti"]}
          />
        </section>
      </div>
    </>
  );
}

// ─── Caricamento dall'archivio ────────────────────────────────────────────────────────────

const NOMI_PREFISSI: Record<PrefissoLegame, string> = { bene: "Immobile", operazione: "Operazione", cantiere: "Cantiere", persona: "Persona" };

/**
 * Prima si sceglie che cosa riguarda il documento (un modulo GET: la scelta resta nell'indirizzo),
 * poi il modulo di caricamento delle schede, con il legame come campo nascosto. I tipi proposti:
 * tutti per l'amministratore, senza «documento d'identità» per gli altri.
 */
function Caricamento({
  parametri,
  scelte,
  legame,
  interno,
  admin,
  annulla,
}: {
  parametri: Parametri;
  scelte: Awaited<ReturnType<typeof scelteCaricamento>>;
  legame: string | undefined;
  interno: boolean;
  admin: boolean;
  annulla: string;
}) {
  const gruppi: { prefisso: PrefissoLegame; gruppo: string; voci: VoceLegame[] }[] = [
    { prefisso: "cantiere", gruppo: "Cantieri", voci: scelte.cantieri },
    { prefisso: "operazione", gruppo: "Operazioni", voci: scelte.operazioni },
    { prefisso: "bene", gruppo: "Immobili", voci: scelte.beni },
    { prefisso: "persona", gruppo: "Persone", voci: scelte.persone },
  ];
  const letto = leggiLegameDocumento(legame);
  const scelta = letto ? gruppi.find((g) => g.prefisso === letto.prefisso)?.voci.find((v) => v.id === letto.id) : undefined;
  const opzioni: GruppoOpzioni[] = gruppi
    .filter((g) => g.voci.length > 0)
    .map((g) => ({ gruppo: g.gruppo, opzioni: g.voci.map((v) => ({ valore: `${g.prefisso}:${v.id}`, etichetta: nomeVoce(v) })) }));
  const tipi = TIPI_DOCUMENTO.filter((t) => admin || t !== "identita").map((t) => ({ valore: t, etichetta: NOMI_TIPI_DOCUMENTO[t] }));
  // I filtri dell'elenco restano com'erano mentre si sceglie.
  const conservati = Object.entries(parametri).filter(([nome]) => !["carica", "legame", "esito", "pagina", "elimina"].includes(nome));

  if (opzioni.length === 0) {
    return (
      <Riquadro titolo="Carica un documento">
        <Vuoto titolo="Non c'è niente a cui legarlo" compatto livello={3} azione={<Pulsante href={annulla} variante="secondario">Torna all&apos;elenco</Pulsante>}>
          {interno
            ? "Un documento riguarda sempre un immobile, un'operazione, un cantiere o una persona: creane prima uno."
            : "Puoi caricare documenti solo nei cantieri a cui sei assegnato: chiedi all'amministratore di assegnarti."}
        </Vuoto>
      </Riquadro>
    );
  }

  return (
    <Riquadro titolo="Carica un documento" azioni={<Link href={annulla}>Chiudi</Link>}>
      {letto && scelta ? (
        <div className={stili.caricamento}>
          <p className={stili.scelto}>
            <span className={stili.sotto}>{NOMI_PREFISSI[letto.prefisso]}</span>
            <strong>{nomeVoce(scelta)}</strong>
            <Link href={conParametri(PERCORSO_ARCHIVIO, parametri, { legame: null, esito: null })}>Cambia</Link>
          </p>
          <ModuloDocumento
            legame={letto.campo}
            tipi={tipi}
            tipoPredefinito={letto.prefisso === "cantiere" ? "sal" : "altro"}
            percorso={PERCORSO_ARCHIVIO}
            visibilita={
              interno ? { cliente: letto.prefisso === "cantiere", investitori: letto.prefisso === "operazione" || letto.prefisso === "persona" } : undefined
            }
          />
          {interno ? null : <p className={stili.nota}>Lo vedono l&apos;amministratore, i soci e i collaboratori del cantiere.</p>}
        </div>
      ) : (
        <form action={PERCORSO_ARCHIVIO} method="get" className={stili.sceltaLegame}>
          {letto && !scelta ? <Avviso tipo="attenzione" titolo="La scelta non è più disponibile: scegli di nuovo." /> : null}
          <input type="hidden" name="carica" value="1" />
          {conservati.flatMap(([nome, valore]) =>
            (Array.isArray(valore) ? valore : [valore]).filter((v): v is string => Boolean(v)).map((v) => <input key={`${nome}-${v}`} type="hidden" name={nome} value={v} />),
          )}
          <Selezione
            etichetta="Che cosa riguarda"
            nome="legame"
            opzioni={opzioni}
            aiuto={interno ? "Il documento comparirà nella scheda di quello che scegli." : "Il documento comparirà nella scheda del cantiere."}
            required
          />
          <div className={stili.comandi}>
            <Pulsante type="submit">Continua</Pulsante>
          </div>
        </form>
      )}
    </Riquadro>
  );
}

// ─── Cancellazione dei documenti di una persona (solo l'amministratore) ──────────────────

function Cancellazione({
  persona,
  documenti,
  totale,
  annulla,
}: {
  persona: { id: string; nome: string };
  documenti: readonly RigaArchivio[];
  totale: number;
  annulla: string;
}) {
  if (documenti.length === 0) {
    return (
      <Riquadro titolo={`Eliminare i documenti di ${persona.nome}`}>
        <Vuoto titolo="Nessun documento di questa persona" compatto livello={3} azione={<Pulsante href={annulla} variante="secondario">Torna all&apos;elenco</Pulsante>} />
      </Riquadro>
    );
  }
  const conservare = documenti.filter((d) => daConservare(d.tipo)).length;
  return (
    <Riquadro titolo={`Eliminare i documenti di ${persona.nome}`} variante="carta" azioni={<Link href={annulla}>Annulla</Link>}>
      <div className={stili.caricamento}>
        <p>
          Spunta i documenti da togliere: schede e file spariscono dall&apos;archivio e non si recuperano. Le cancellazioni restano nel registro attività,
          senza il contenuto.
        </p>
        {conservare > 0 ? (
          <Avviso tipo="attenzione" titolo="Alcuni partono non spuntati">
            Fatture, ricevute, contratti, rogiti ed estratti di solito vanno conservati anche dopo una richiesta di cancellazione. Toglili solo se il
            commercialista è d&apos;accordo.
          </Avviso>
        ) : null}
        {totale > documenti.length ? (
          <Avviso tipo="info" titolo={`Qui ci sono i ${documenti.length} più recenti su ${totale}`}>
            Dopo l&apos;eliminazione, riapri questa pagina per gli altri.
          </Avviso>
        ) : null}
        <form id="elimina-documenti" action={eliminaDocumentiAzione} className={stili.elencoCaselle}>
          <input type="hidden" name="persona" value={persona.id} />
          {documenti.slice(0, MASSIMO_ELIMINABILI).map((d) => (
            <Casella
              key={d.id}
              nome="documenti"
              valore={d.id}
              defaultChecked={!daConservare(d.tipo)}
              etichetta={`${d.titolo} · ${NOMI_TIPI_DOCUMENTO[d.tipo]}${d.data_documento ? ` del ${d.data_documento.split("-").reverse().join("/")}` : ""}`}
              aiuto={daConservare(d.tipo) ? "Di solito da conservare." : undefined}
            />
          ))}
        </form>
        <div className={stili.comandi}>
          <Dialogo
            titolo={`Eliminare i documenti scelti di ${persona.nome}?`}
            apri={{ etichetta: "Elimina i documenti scelti", variante: "pericolo" }}
            descrizione="Schede e file spariscono dall'archivio e non si recuperano. Le fatture e i movimenti che li usavano restano, senza il file."
            azioni={
              <Pulsante type="submit" form="elimina-documenti" variante="pericolo">
                Elimina definitivamente
              </Pulsante>
            }
          >
            <p>Si tolgono solo i documenti spuntati nell&apos;elenco.</p>
          </Dialogo>
        </div>
      </div>
    </Riquadro>
  );
}
