// La scheda immobile, usata da tutto il gestionale (Pipeline, aste, operazioni, cantieri): in
// testa codice e nome, poi l'annuncio della Pipeline o il lotto d'asta, i dati dell'immobile, le
// Note mie e le Note AI, i calcoli, la check list documentale, i sopralluoghi, i documenti e lo
// storico. Si apre dall'id (/immobili/<uuid>) o dal codice breve (/immobili/ML-031).
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { adesso, dataIso, formatoSuperficie } from "@/lib/formato";
import { comeUtente, richiediInterno, utenteCorrente } from "@/server/contesto";
import { beneBreve, idDaCodice, leggiImmobile, type SchedaImmobile } from "@/server/moduli/immobili";
import { gruppiDiEsempio } from "@/server/parametri";
import { eInterno } from "@/server/ruoli";
import {
  Avviso,
  Colonne,
  DataRelativa,
  EtichettaStato,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  MenuAzioni,
  Pila,
  Pulsante,
  Sezione,
  SeparatoreAzioni,
  VoceAzione,
  Vuoto,
  type Briciola,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NoteAi } from "../../_parti/NoteAi";
import { Storico } from "../../_parti/Storico";
import { SezioneDocumenti } from "../../_parti/documenti/SezioneDocumenti";
import { esclusioneDallaPipeline, giudizioPrezzo, nomeDi, NOMI_STATI, TONI_STATI } from "../../mercato/valori";
import { Calcoli } from "../_parti/Calcoli";
import { Checklist } from "../_parti/Checklist";
import { Collegamenti } from "../_parti/Collegamenti";
import { DatiImmobile } from "../_parti/DatiImmobile";
import { NoteMie } from "../_parti/NoteMie";
import { SezioneAnnuncio } from "../_parti/SezioneAnnuncio";
import { SezioneAsta } from "../_parti/SezioneAsta";
import { Sopralluoghi } from "../_parti/Sopralluoghi";
import {
  avanzamentoChecklist,
  eCodiceBene,
  eUuid,
  maxStimato,
  NOMI_CAMPI_BENE,
  NOMI_CANALI,
  NOMI_FONTI_MAX,
  NOMI_STATI_LOTTO,
  NOMI_TIPOLOGIE,
} from "../valori";
import stili from "../scheda.module.css";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const utente = await utenteCorrente();
  if (!utente || !eInterno(utente.ruolo) || !eUuid(id)) return { title: "Scheda immobile" };
  const bene = await beneBreve(utente, id);
  return { title: bene ? `${bene.codice} · ${bene.nome}` : "Scheda immobile" };
}

/** L'indirizzo letto come codice breve: «ml-031» diventa «ML-031»; un indirizzo malformato non è niente. */
function comeCodice(id: string): string {
  try {
    return decodeURIComponent(id).trim().toUpperCase();
  } catch {
    return "";
  }
}

/** Da dove si arriva di solito: la Pipeline (o l'Archivio), le Aste, le Operazioni, i Cantieri. */
function briciole(scheda: SchedaImmobile): Briciola[] {
  if (scheda.annuncio) {
    return scheda.annuncio.stato === "archiviato"
      ? [{ etichetta: "Mercato libero" }, { etichetta: "Archivio", href: "/mercato/archivio" }]
      : [{ etichetta: "Mercato libero" }, { etichetta: "Pipeline", href: "/mercato" }];
  }
  if (scheda.lotto) return [{ etichetta: "Aste" }, { etichetta: "Lotti vivi", href: "/aste" }];
  if (scheda.operazione) return [{ etichetta: "Operazioni", href: "/operazioni" }];
  if (scheda.cantieri.length > 0) return [{ etichetta: "Cantieri", href: "/cantieri" }];
  return [{ etichetta: "Immobili" }];
}

/** «Appartamento, 90 m², piano 2. Mercato libero.»: solo ciò che è scritto. */
function sottotitolo(scheda: SchedaImmobile): string {
  const { bene } = scheda;
  const com = [
    nomeDi(NOMI_TIPOLOGIE, bene.tipologia),
    bene.mqCommerciali !== null ? formatoSuperficie(bene.mqCommerciali) : null,
    bene.piano ? `piano ${bene.piano}` : null,
  ].filter((parte): parte is string => Boolean(parte));
  const canale = nomeDi(NOMI_CANALI, bene.canale);
  const frase = com.length > 0 ? `${com.join(", ")}.` : "";
  return [frase.charAt(0).toUpperCase() + frase.slice(1), canale ? `${canale}.` : ""].filter(Boolean).join(" ");
}

export default async function PaginaImmobile({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;

  // Dal codice breve (ML-031, anche scritto in minuscolo) all'indirizzo vero della scheda.
  const codice = comeCodice(id);
  if (eCodiceBene(codice)) {
    const trovato = await idDaCodice(utente, codice);
    if (!trovato) notFound();
    redirect(`/immobili/${trovato}`);
  }
  if (!eUuid(id)) notFound();

  const [scheda, esempio] = await Promise.all([leggiImmobile(utente, id), comeUtente(utente, gruppiDiEsempio)]);
  if (!scheda) notFound();
  const { bene, annuncio, lotto } = scheda;
  const oggi = dataIso(adesso());

  const giudizio = giudizioPrezzo(annuncio?.prezzoRichiesto ?? null, bene.offertaMax, bene.prezzoLimite);
  const fonte = nomeDi(NOMI_FONTI_MAX, bene.fonteMax);
  const stimati = maxStimato(bene.fonteMax);
  const checklist = avanzamentoChecklist(scheda.checklist);
  const conNumeri = bene.offertaMax !== null || bene.prezzoLimite !== null || scheda.calcoli.length > 0;
  // «Metti in Pipeline» solo per chi non ha già un altro flusso: la stessa regola del server.
  const fuoriPipeline =
    !annuncio && esclusioneDallaPipeline({ lotto: lotto !== null, operazione: scheda.operazione !== null, canale: bene.canale }) === null;

  return (
    <>
      <IntestazionePagina
        briciole={briciole(scheda)}
        sopratitolo={
          <>
            <span className={stili.codice}>{bene.codice}</span>
            {annuncio ? <EtichettaStato tono={TONI_STATI[annuncio.stato]}>{NOMI_STATI[annuncio.stato]}</EtichettaStato> : null}
            {!annuncio && lotto ? <EtichettaStato tono="neutro">{nomeDi(NOMI_STATI_LOTTO, lotto.stato) ?? lotto.stato}</EtichettaStato> : null}
            <span className="grigio">
              Aggiornato <DataRelativa valore={bene.aggiornatoIl} mostraData={false} oggi={oggi} />
            </span>
          </>
        }
        titolo={bene.nome}
        sottotitolo={sottotitolo(scheda) || undefined}
        azioni={
          <>
            <Pulsante href={`/immobili/${bene.id}/modifica`} variante="secondario" icona="matita">
              Modifica dati
            </Pulsante>
            <MenuAzioni>
              {annuncio ? (
                <VoceAzione href={`/immobili/${bene.id}/annuncio`} icona="matita">
                  Modifica annuncio
                </VoceAzione>
              ) : null}
              {fuoriPipeline ? (
                <VoceAzione href={`/immobili/${bene.id}/annuncio`} icona="mercato">
                  Metti in Pipeline
                </VoceAzione>
              ) : null}
              {/* Un lotto per immobile: se c'è già, la scheda porta al suo (sezione Asta). */}
              {eInterno(utente.ruolo) && !lotto ? (
                <VoceAzione href={`/aste/nuovo?bene=${bene.id}`} icona="aste">
                  Metti all&apos;asta
                </VoceAzione>
              ) : null}
              <VoceAzione href={`/sopralluogo/nuovo?bene=${bene.id}`} icona="sopralluogo">
                Nuovo sopralluogo
              </VoceAzione>
              <VoceAzione href={`/immobili/${bene.id}/checklist/nuova`} icona="piu">
                Aggiungi voce alla check list
              </VoceAzione>
              <VoceAzione href="#checklist" icona="documenti">
                Vai alla check list
              </VoceAzione>
              {utente.eAdmin ? (
                <>
                  <SeparatoreAzioni />
                  <VoceAzione href={`/immobili/${bene.id}/note`} icona="matita">
                    Note mie
                  </VoceAzione>
                </>
              ) : null}
            </MenuAzioni>
          </>
        }
        azionePrincipale={
          <Pulsante href={`/conti/nuovo?bene=${bene.id}`} icona="piu">
            Nuovo calcolo
          </Pulsante>
        }
      />

      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />

        <GruppoKpi etichetta={`${bene.codice} in numeri`}>
          {lotto && !annuncio ? (
            <Kpi
              etichetta="Prezzo base"
              valore={<Importo valore={lotto.prezzoBase} decimali={0} />}
              nota={lotto.offertaMinima !== null ? <>Offerta minima <Importo valore={lotto.offertaMinima} decimali={0} /></> : undefined}
            />
          ) : (
            <Kpi
              etichetta="Prezzo richiesto"
              valore={<Importo valore={annuncio?.prezzoRichiesto} decimali={0} />}
              tono={giudizio.tono === "spento" ? "neutro" : giudizio.tono}
              giudizio={giudizio.parola ?? undefined}
              nota={
                annuncio && annuncio.prezzoRichiesto !== null && giudizio.parola === null ? "Senza offerta max e prezzo limite non si giudica" : undefined
              }
            />
          )}
          <Kpi
            etichetta="Offerta max"
            valore={<Importo valore={bene.offertaMax} decimali={0} />}
            nota={fonte ? fonte.charAt(0).toUpperCase() + fonte.slice(1) : "Si fissa con un calcolo"}
            stima={stimati && bene.offertaMax !== null}
          />
          <Kpi
            etichetta="Prezzo limite"
            valore={<Importo valore={bene.prezzoLimite} decimali={0} />}
            nota={bene.prezzoLimite !== null ? "Oltre questo prezzo non si compra" : "Si fissa con un calcolo"}
            stima={stimati && bene.prezzoLimite !== null}
          />
          <Kpi
            etichetta="Check list"
            valore={checklist.totale > 0 ? `${checklist.chiuse} di ${checklist.totale}` : "—"}
            tono={checklist.problemi > 0 ? "negativo" : "neutro"}
            giudizio={checklist.problemi > 0 ? (checklist.problemi === 1 ? "1 problema" : `${checklist.problemi} problemi`) : undefined}
            nota={checklist.totale > 0 ? "Voci chiuse: verificate o non servono" : "Nessuna voce ancora"}
            href="#checklist"
          />
        </GruppoKpi>

        {esempio.length > 0 && conNumeri ? (
          <Avviso tipo="attenzione" variante="striscia" titolo="Parametri di esempio">
            I parametri in vigore sono ancora di esempio ({esempio.join(", ")}): offerta max, prezzo limite e calcoli sono indicativi.
          </Avviso>
        ) : null}

        <Colonne schema="2-1">
          <Pila spazio="sezioni">
            {annuncio ? <SezioneAnnuncio utente={utente} bene={bene} annuncio={annuncio} oggi={oggi} /> : null}
            {lotto ? <SezioneAsta lotto={lotto} oggi={oggi} /> : null}
            {fuoriPipeline ? (
              <Sezione titolo="Pipeline">
                <Vuoto
                  titolo="Non è in Pipeline"
                  livello={3}
                  compatto
                  azione={
                    <Pulsante href={`/immobili/${bene.id}/annuncio`} variante="secondario" icona="mercato">
                      Metti in Pipeline
                    </Pulsante>
                  }
                >
                  Con l&apos;annuncio l&apos;immobile entra nella Pipeline: prezzo richiesto, contatto, stato e prossima mossa.
                </Vuoto>
              </Sezione>
            ) : null}
            <DatiImmobile bene={bene} />
          </Pila>
          <Pila spazio="sezioni">
            <NoteMie beneId={bene.id} testo={bene.noteMie} eAdmin={utente.eAdmin} />
            <NoteAi utente={utente} legame={{ beneId: bene.id }} />
            <Collegamenti beneId={bene.id} operazione={scheda.operazione} cantieri={scheda.cantieri} collegati={scheda.collegati} />
          </Pila>
        </Colonne>

        <Calcoli beneId={bene.id} calcoli={scheda.calcoli} esempio={esempio} />
        <Checklist beneId={bene.id} voci={scheda.checklist} />
        <Sopralluoghi beneId={bene.id} sopralluoghi={scheda.sopralluoghi} />
        <SezioneDocumenti utente={utente} legame={{ beneId: bene.id }} percorso={`/immobili/${bene.id}`} tipoPredefinito="visura" />
        <Storico utente={utente} tabella={["beni", "beni_riservati"]} rigaId={bene.id} nomi={NOMI_CAMPI_BENE} />
      </Pila>
    </>
  );
}
