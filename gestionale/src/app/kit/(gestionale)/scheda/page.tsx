// PAGINA MODELLO: scheda di dettaglio con schede (tab come collegamenti), indicatori, dati e conti.
// Da copiare per le schede dei moduli (immobile, lotto, operazione, cantiere). Ogni scheda è un
// indirizzo diverso (?scheda=conti): nel modulo vero diventano sottocartelle (/mercato/[codice]/conti).
// Tutto segue l'immobile scelto (?codice=, dalla pipeline): giudizi, conti, scadenze e cronologia.
import type { Metadata } from "next";
import Link from "next/link";
import {
  BarraAvanzamento,
  CaricaFile,
  Colonne,
  conParametri,
  Data,
  DataRelativa,
  Dato,
  Dialogo,
  ElencoDati,
  EtichettaBozza,
  EtichettaStato,
  EtichettaStima,
  Galleria,
  GraficoBarre,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  MenuAzioni,
  Percentuale,
  Pila,
  Pulsante,
  Riquadro,
  Schede,
  Sezione,
  SeparatoreAzioni,
  Superficie,
  Tabella,
  Avviso,
  VoceAzione,
  Vuoto,
  parametro,
  parametroTra,
  tonoDaSoglie,
  type Colonna,
  type Flash,
  type Parametri,
  type Tono,
} from "@/ui";
import { formatoEuro, formatoPercentuale } from "@/lib/formato";
import { MessaggioFlash } from "@/ui/server";
import { archiviaDiProva, caricaDiProva } from "../../azioni";
import {
  contoEconomico,
  DOCUMENTI_ML031,
  giorno,
  PARAMETRI_ESEMPIO,
  PIPELINE,
  STATI_PIPELINE,
  type Documento,
  type ImmobilePipeline,
  type StatoPipeline,
  type VoceCosto,
} from "../../dati";
import { soloKit } from "../../guardia";
import stili from "./scheda.module.css";

export const metadata: Metadata = { title: "Scheda immobile" };

const PERCORSO = "/kit/scheda";
const SCHEDE = ["riepilogo", "conti", "documenti", "sopralluoghi", "cronologia"] as const;
type NomeScheda = (typeof SCHEDE)[number];

const MESSAGGI: Record<string, Flash> = {
  offerta: { tipo: "successo", testo: "Offerta registrata." },
  preventivo: { tipo: "successo", testo: "Preventivo chiesto a Ragoni Renovation: arriva di solito in 3 giorni lavorativi." },
};

const { roiObiettivo, roiMinimo, mesi: MESI } = PARAMETRI_ESEMPIO;
const SOGLIE_ROI = { obiettivo: roiObiettivo, limite: roiMinimo, meglio: "alto" } as const;
const percento = (frazione: number) => formatoPercentuale(frazione, { decimali: 0 });

// Le parole dei giudizi: il colore non viaggia mai da solo.
const GIUDIZIO_PREZZO: Partial<Record<Tono, string>> = {
  positivo: "entro il prezzo max",
  attenzione: "tra il max e il limite",
  negativo: "oltre il limite",
};
const GIUDIZIO_ROI: Partial<Record<Tono, string>> = {
  positivo: "in linea con l'obiettivo",
  attenzione: `sotto l'obiettivo del ${percento(roiObiettivo)}`,
  negativo: `sotto il minimo del ${percento(roiMinimo)}`,
};

/** Fin dove è arrivato l'immobile: decide scadenze, documenti, sopralluoghi e cronologia. */
const VISITATI: readonly StatoPipeline[] = ["visitato", "offerta", "trattativa", "acquistato", "scartato"];
const CON_PROPOSTA: readonly StatoPipeline[] = ["offerta", "trattativa", "acquistato"];

/** Quanti documenti ha raccolto l'immobile, fase per fase (DOCUMENTI_ML031 è in ordine di arrivo). */
const DOCUMENTI_PER_FASE: Record<StatoPipeline, number> = {
  nuovo: 1,
  "da-visitare": 1,
  visitato: 2,
  scartato: 2,
  offerta: 4,
  trattativa: 7,
  // A rogito fatto la bozza del compromesso non serve più.
  acquistato: 6,
};

/** I documenti che il notaio chiede per il rogito. */
const DOCUMENTI_ROGITO = [
  "Visura catastale",
  "Planimetria catastale",
  "Atto di provenienza",
  "APE",
  "Visura ipotecaria",
  "Certificato di agibilità",
  "Conformità degli impianti",
  "Regolamento di condominio",
] as const;

const ELENCO = new Intl.ListFormat("it", { type: "conjunction" });

/** Dentro una frase i nomi vanno in minuscolo, le sigle («APE») restano come sono. */
function inFrase(nome: string): string {
  return nome === nome.toUpperCase() ? nome : nome.charAt(0).toLowerCase() + nome.slice(1);
}

function scadenzeDi(immobile: ImmobilePipeline): { cosa: string; quando: string }[] {
  if (immobile.stato === "acquistato" || immobile.stato === "scartato") return [];
  if (!VISITATI.includes(immobile.stato)) {
    return [
      { cosa: "Visita con l'agenzia", quando: giorno(2) },
      { cosa: "Planimetria dal venditore", quando: giorno(6) },
    ];
  }
  if (immobile.stato === "visitato") {
    return [
      { cosa: "Preventivo di Ragoni Renovation", quando: giorno(3) },
      { cosa: "Visura ipotecaria", quando: giorno(-1) },
    ];
  }
  return [
    { cosa: "Risposta del venditore alla proposta", quando: giorno(2) },
    { cosa: "Sopralluogo con l'impresa", quando: giorno(6) },
    { cosa: "Visura ipotecaria", quando: giorno(-1) },
  ];
}

function cronologiaDi(immobile: ImmobilePipeline): { quando: string; cosa: string; chi: string }[] {
  const eventi = [
    {
      quando: `${giorno(-12)}T09:05:00+01:00`,
      cosa: immobile.fonte === "Agenzia" || immobile.fonte === "Passaparola" ? `Immobile inserito a mano, fonte: ${immobile.fonte.toLowerCase()}` : `Immobile inserito da annuncio ${immobile.fonte}`,
      chi: immobile.fonte === "Agenzia" || immobile.fonte === "Passaparola" ? "Giulia Serra" : "Importazione",
    },
  ];
  if (VISITATI.includes(immobile.stato)) {
    eventi.unshift({ quando: `${giorno(-5)}T16:30:00+01:00`, cosa: "Sopralluogo con 12 foto e 3 note", chi: "Luca Pisano" });
  }
  if (CON_PROPOSTA.includes(immobile.stato)) {
    const proposta = Math.round((Math.min(immobile.prezzo, immobile.max ?? immobile.prezzo) * 0.985) / 1_000) * 1_000;
    eventi.unshift({ quando: `${giorno(-3)}T17:40:00+01:00`, cosa: `Proposta d'acquisto a ${formatoEuro(proposta, { decimali: 0 })} inviata all'agenzia`, chi: "Giulia Serra" });
  }
  // L'ultimo fatto è il cambio di stato: la sua data è quella di «Aggiornato» in testa.
  if (immobile.stato !== "nuovo") {
    eventi.unshift({ quando: `${immobile.aggiornato}T10:15:00+01:00`, cosa: `Stato cambiato in «${STATI_PIPELINE[immobile.stato].etichetta}»`, chi: "Giulia Serra" });
  }
  return eventi;
}

const COLONNE_COSTI: Colonna<VoceCosto>[] = [
  { chiave: "voce", titolo: "Voce", principale: true, larghezza: "larga", cella: (costo) => costo.voce },
  { chiave: "categoria", titolo: "Categoria", telefono: "nascondi", cella: (costo) => costo.categoria },
  { chiave: "nota", titolo: "Nota", telefono: "nascondi", cella: (costo) => costo.nota ?? <span className="grigio">—</span> },
  { chiave: "importo", titolo: "Importo", tipo: "numero", cella: (costo) => <Importo valore={costo.importo} decimali={0} /> },
];

const COLONNE_DOCUMENTI: Colonna<Documento>[] = [
  {
    chiave: "nome",
    titolo: "Documento",
    principale: true,
    larghezza: "larga",
    cella: (documento) => (
      <span className={stili.documento}>
        {documento.nome}
        {documento.bozza ? <EtichettaBozza /> : null}
      </span>
    ),
  },
  { chiave: "tipo", titolo: "Tipo", larghezza: "stretta", cella: (documento) => documento.tipo },
  { chiave: "caricato", titolo: "Caricato", larghezza: "stretta", cella: (documento) => <Data valore={documento.caricato} /> },
  { chiave: "peso", titolo: "Peso", tipo: "numero", telefono: "nascondi", cella: (documento) => documento.peso },
  {
    chiave: "azioni",
    titolo: <span className="solo-lettori">Azioni</span>,
    etichetta: "Azioni",
    tipo: "azioni",
    cella: (documento) => (
      <MenuAzioni etichetta={`Azioni su ${documento.nome}`} soloIcona>
        <VoceAzione href="/kit/foto/4" scarica icona="scarica">
          Scarica
        </VoceAzione>
        <VoceAzione href="/kit/modulo" icona="matita">
          Rinomina
        </VoceAzione>
      </MenuAzioni>
    ),
  },
];

export default async function PaginaScheda({ searchParams }: { searchParams: Promise<Parametri> }) {
  soloKit();
  const parametri = await searchParams;
  const scheda = parametroTra(parametri, "scheda", SCHEDE, "riepilogo");
  const codice = parametro(parametri, "codice") ?? "ML-031";
  const immobile = PIPELINE.find((voce) => voce.codice === codice) ?? PIPELINE[0];
  if (!immobile) return null;
  const [comune, via] = immobile.indirizzo.split(" - ");
  const stato = STATI_PIPELINE[immobile.stato];
  const indirizzoScheda = (nome: NomeScheda) => conParametri(PERCORSO, parametri, { scheda: nome === "riepilogo" ? null : nome, esito: null });

  // I giudizi vengono dalle soglie dell'immobile (prezzo max e limite) e da quelle del ROI.
  const conto = contoEconomico(immobile);
  const sogliePrezzo = immobile.max !== null && immobile.limite !== null ? ({ obiettivo: immobile.max, limite: immobile.limite, meglio: "basso" } as const) : null;
  const tonoPrezzo = tonoDaSoglie(immobile.prezzo, sogliePrezzo);
  const tonoRoi = conto ? tonoDaSoglie(conto.roi, SOGLIE_ROI) : "neutro";
  const visitato = VISITATI.includes(immobile.stato);
  const documenti = DOCUMENTI_ML031.slice(0, DOCUMENTI_PER_FASE[immobile.stato]);
  // Il conto dei documenti per il rogito ha senso da quando c'è un'offerta fino all'acquisto.
  const versoIlRogito = immobile.stato === "offerta" || immobile.stato === "trattativa";
  const mancantiRogito = DOCUMENTI_ROGITO.filter((nome) => !documenti.some((documento) => documento.nome === nome));
  const raccoltiRogito = DOCUMENTI_ROGITO.length - mancantiRogito.length;
  const scadenze = scadenzeDi(immobile);
  const segnalato = immobile.fonte === "Agenzia" || immobile.fonte === "Passaparola";
  const senzaConto = (
    <Vuoto
      titolo="Conto economico non ancora calcolato"
      livello={3}
      compatto
      azione={
        <Pulsante href={conParametri(PERCORSO, parametri, { esito: "preventivo" })} variante="secondario">
          Chiedi il preventivo
        </Pulsante>
      }
    >
      Manca il preventivo dei lavori: senza quello non ci sono prezzo max, limite e ROI.
    </Vuoto>
  );

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Mercato libero" },
          { etichetta: "Pipeline", href: "/kit/pipeline" },
        ]}
        sopratitolo={
          <>
            <span className={stili.codice}>{immobile.codice}</span>
            <EtichettaStato tono={stato.tono}>{stato.etichetta}</EtichettaStato>
            <span className="grigio">
              Aggiornato <DataRelativa valore={immobile.aggiornato} mostraData={false} />
            </span>
          </>
        }
        titolo={via ?? immobile.indirizzo}
        sottotitolo={`${comune ?? "Cagliari"}, ${immobile.zona}. ${immobile.tipologia}, ${immobile.mq} m², piano ${immobile.piano.toLowerCase()}.`}
        azioni={
          <>
            <Pulsante href="/kit/modulo" variante="secondario" icona="matita">
              Modifica
            </Pulsante>
            <MenuAzioni>
              <VoceAzione href="/kit/modulo" icona="piu">
                Duplica
              </VoceAzione>
              <VoceAzione href="/kit/foto/4" scarica icona="scarica">
                Scarica la scheda
              </VoceAzione>
              <SeparatoreAzioni />
              <VoceAzione href="/mercato/archivio" icona="documenti">
                Vai all&apos;archivio
              </VoceAzione>
            </MenuAzioni>
            <Dialogo
              titolo={`Archiviare ${immobile.codice}?`}
              descrizione="L'immobile esce dalla pipeline e va nell'archivio. Puoi riprenderlo quando vuoi."
              apri={{ etichetta: "Archivia", variante: "pericolo" }}
              azioni={
                <Pulsante type="submit" form="modulo-archivia" variante="pericolo">
                  Archivia {immobile.codice}
                </Pulsante>
              }
            >
              <form id="modulo-archivia" action={archiviaDiProva}>
                <input type="hidden" name="codice" value={immobile.codice} />
                <p>
                  Offerte, documenti e foto restano collegati all&apos;immobile. Gli avvisi di prezzo si fermano.
                </p>
              </form>
            </Dialogo>
          </>
        }
        azionePrincipale={
          <Pulsante href={conParametri(PERCORSO, parametri, { esito: "offerta" })} icona="piu">
            Registra offerta
          </Pulsante>
        }
      >
        <Schede
          etichetta="Sezioni della scheda immobile"
          attiva={indirizzoScheda(scheda)}
          schede={[
            { etichetta: "Riepilogo", href: indirizzoScheda("riepilogo") },
            { etichetta: "Conti", href: indirizzoScheda("conti") },
            { etichetta: "Documenti", href: indirizzoScheda("documenti"), conteggio: documenti.length },
            { etichetta: "Sopralluoghi", href: indirizzoScheda("sopralluoghi"), conteggio: visitato ? 1 : 0 },
            { etichetta: "Cronologia", href: indirizzoScheda("cronologia") },
          ]}
        />
      </IntestazionePagina>

      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} messaggi={MESSAGGI} />

        {scheda === "riepilogo" ? (
          <>
            <GruppoKpi etichetta={`${immobile.codice} in numeri`}>
              <Kpi
                etichetta="Prezzo richiesto"
                valore={<Importo valore={immobile.prezzo} decimali={0} />}
                tono={tonoPrezzo}
                giudizio={GIUDIZIO_PREZZO[tonoPrezzo]}
                nota={immobile.limite !== null ? <>Limite <Importo valore={immobile.limite} decimali={0} /></> : "Senza conti non si giudica"}
              />
              <Kpi
                etichetta="Prezzo max"
                valore={<Importo valore={immobile.max} decimali={0} />}
                nota={immobile.max !== null ? `Per il ROI obiettivo del ${percento(roiObiettivo)}` : "Manca il preventivo dei lavori"}
              />
              <Kpi
                etichetta="ROI annualizzato"
                valore={<Percentuale frazione={conto?.roi} decimali={1} />}
                tono={tonoRoi}
                giudizio={GIUDIZIO_ROI[tonoRoi]}
                nota={`Al prezzo richiesto, in ${MESI} mesi`}
              />
              <Kpi etichetta="Utile netto" valore={<Importo valore={conto?.utile} decimali={0} />} nota="Dopo le imposte" stima={conto !== null} />
            </GruppoKpi>

            <Colonne schema="2-1">
              <Pila spazio="sezioni">
                <Sezione titolo="Dati dell'immobile">
                  <ElencoDati colonne={2}>
                    <Dato termine="Indirizzo">{immobile.indirizzo}</Dato>
                    <Dato termine="Zona">{immobile.zona}</Dato>
                    <Dato termine="Tipologia">{immobile.tipologia}</Dato>
                    <Dato termine="Superficie commerciale" numero>
                      <Superficie mq={immobile.mq} />
                    </Dato>
                    <Dato termine="Piano">{immobile.piano.startsWith("Terra") ? immobile.piano : `${immobile.piano}, con ascensore`}</Dato>
                    <Dato termine="Stato">Da ristrutturare</Dato>
                    <Dato termine="Classe energetica">G</Dato>
                    <Dato termine="Anno di costruzione" numero>
                      1962
                    </Dato>
                    <Dato termine="Fonte" nota={<>{segnalato ? "Segnalato il" : "Annuncio visto il"} <Data valore={giorno(-12)} /></>}>
                      {immobile.fonte}
                    </Dato>
                    <Dato termine="Referente">Agenzia Campione, sig.ra Melis</Dato>
                    <Dato termine="Note" largo>
                      Infissi originali, impianto elettrico da rifare. Il proprietario tratta: ha già comprato un&apos;altra casa.
                    </Dato>
                  </ElencoDati>
                </Sezione>

                <Sezione
                  titolo="Conto economico stimato"
                  descrizione="Al prezzo richiesto, con i parametri di esempio. Le cifre vengono dal motore dei conti."
                  azioni={conto ? <EtichettaStima /> : undefined}
                >
                  {conto ? (
                    <ElencoDati>
                      <Dato termine="Rivendita stimata" numero>
                        <Importo valore={conto.rivendita} decimali={0} />
                      </Dato>
                      <Dato termine="Costi totali" numero nota={<>Acquisto, lavori, vendita e gestione: <Link href={indirizzoScheda("conti")}>vedi Conti</Link></>}>
                        <Importo valore={-conto.costi} decimali={0} />
                      </Dato>
                      <Dato termine="Margine lordo" numero>
                        <Importo valore={conto.margine} decimali={0} />
                      </Dato>
                      <Dato termine="Imposte stimate" numero nota={conto.imposte > 0 ? "IRES e IRAP sul margine" : "Nessuna: il margine è negativo"}>
                        <Importo valore={-conto.imposte} decimali={0} />
                      </Dato>
                      <Dato termine="Utile netto stimato" numero totale>
                        <Importo valore={conto.utile} decimali={0} />
                      </Dato>
                      <Dato termine="ROI annualizzato" numero nota={`Obiettivo ${percento(roiObiettivo)}, minimo ${percento(roiMinimo)}`}>
                        <Percentuale frazione={conto.roi} decimali={1} soglie={SOGLIE_ROI} />
                      </Dato>
                    </ElencoDati>
                  ) : (
                    senzaConto
                  )}
                </Sezione>
              </Pila>

              <Pila spazio="largo">
                <Riquadro titolo="Prossime scadenze">
                  {scadenze.length > 0 ? (
                    <ul className={stili.scadenze}>
                      {scadenze.map((scadenza) => (
                        <li key={scadenza.cosa}>
                          <span>{scadenza.cosa}</span>
                          <DataRelativa valore={scadenza.quando} tipo="scadenza" />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="grigio piccolo">Nessuna scadenza: l&apos;immobile è {stato.etichetta.toLowerCase()}.</p>
                  )}
                </Riquadro>
                {versoIlRogito ? (
                  <Riquadro titolo="Documenti per il rogito" piede={<Link href={indirizzoScheda("documenti")}>Vai ai documenti</Link>}>
                    <BarraAvanzamento
                      etichetta="Documenti raccolti"
                      valore={raccoltiRogito}
                      massimo={DOCUMENTI_ROGITO.length}
                      testo={`${raccoltiRogito} di ${DOCUMENTI_ROGITO.length}`}
                      nota={mancantiRogito.length > 0 ? `Mancano ${ELENCO.format(mancantiRogito.map(inFrase))}.` : "Ci sono tutti: si può fissare il rogito."}
                    />
                  </Riquadro>
                ) : null}
                {visitato ? (
                  <Riquadro titolo={<>Sopralluogo del <Data valore={giorno(-5)} formato="estesa" /></>} variante="carta" piede={<Link href={indirizzoScheda("sopralluoghi")}>Tutte le foto</Link>}>
                    <Galleria
                      etichetta="Foto del sopralluogo"
                      fitta
                      foto={[
                        { n: 1, alt: "Bagno da rifare" },
                        { n: 2, alt: "Facciata del palazzo" },
                        { n: 3, alt: "Cucina" },
                        { n: 4, alt: "Pianta dell'appartamento" },
                      ].map((foto) => ({ src: `/kit/foto/${foto.n}`, alt: foto.alt, larghezza: 800, altezza: 600 }))}
                    />
                  </Riquadro>
                ) : (
                  <Riquadro titolo="Sopralluogo" variante="carta">
                    <p className="piccolo">
                      Visita con l&apos;agenzia il <Data valore={giorno(2)} formato="estesa" />. Le foto si scattano dal telefono, dalla pagina Sopralluogo.
                    </p>
                  </Riquadro>
                )}
              </Pila>
            </Colonne>
          </>
        ) : null}

        {scheda === "conti" && conto ? (
          <>
            <Sezione titolo="Costi previsti" descrizione="Ogni voce del conto economico, al prezzo richiesto." azioni={<EtichettaStima />}>
              <Tabella
                didascalia={`Costi previsti per ${immobile.codice}`}
                colonne={COLONNE_COSTI}
                righe={conto.voci}
                chiave={(costo) => costo.voce}
                totali={{ importo: <Importo valore={conto.costi} decimali={0} /> }}
                etichettaTotali="Totale costi"
              />
            </Sezione>
            <Sezione titolo="Dove vanno i soldi">
              <GraficoBarre
                titolo="Costi per categoria, in euro"
                formato="euro-intero"
                dati={(["Acquisto", "Lavori", "Vendita", "Gestione"] as const).map((categoria) => ({
                  etichetta: categoria,
                  valore: conto.voci.filter((costo) => costo.categoria === categoria).reduce((somma, costo) => somma + costo.importo, 0),
                }))}
                nota="Somma delle voci della tabella sopra."
              />
            </Sezione>
          </>
        ) : null}

        {scheda === "conti" && !conto ? <Sezione titolo="Costi previsti">{senzaConto}</Sezione> : null}

        {scheda === "documenti" ? (
          <>
            <Sezione titolo="Documenti">
              <Tabella
                didascalia={`Documenti di ${immobile.codice}`}
                colonne={COLONNE_DOCUMENTI}
                righe={documenti}
                chiave={(documento) => documento.nome}
                collegamento={() => "/kit/foto/4"}
              />
            </Sezione>
            <Sezione titolo="Carica documenti" livello={2}>
              <form action={caricaDiProva} className={stili.carica}>
                <input type="hidden" name="codice" value={immobile.codice} />
                <CaricaFile nome="documenti" etichetta="Documenti" aiuto="PDF, Word o foto, fino a 4 MB ciascuno." accetta=".pdf,.doc,.docx,image/*" multiplo />
                <div>
                  <Pulsante type="submit" icona="carica">
                    Carica documenti
                  </Pulsante>
                </div>
              </form>
            </Sezione>
          </>
        ) : null}

        {scheda === "sopralluoghi" && !visitato ? (
          <Vuoto titolo="Nessun sopralluogo" livello={2}>
            La visita con l&apos;agenzia è il <Data valore={giorno(2)} formato="estesa" />. Le foto scattate dal telefono con la pagina Sopralluogo compaiono qui.
          </Vuoto>
        ) : null}

        {scheda === "sopralluoghi" && visitato ? (
          <Sezione titolo={<>Sopralluogo del <Data valore={giorno(-5)} formato="estesa" /></>} descrizione="Foto scattate dal telefono con la pagina Sopralluogo.">
            <Galleria
              etichetta="Foto del sopralluogo"
              foto={[
                { n: 0, alt: "Soggiorno con la finestra sul cortile", didascalia: "Soggiorno: luce buona, pavimento da cambiare" },
                { n: 1, alt: "Bagno con sanitari vecchi", didascalia: "Bagno da rifare completamente" },
                { n: 5, alt: "Macchia di umidità sotto la finestra", didascalia: "Umidità sotto la finestra della camera" },
                { n: 3, alt: "Cucina con mobili vecchi", didascalia: "Cucina: impianti da spostare" },
                { n: 2, alt: "Facciata del palazzo", didascalia: "Facciata rifatta nel 2019" },
                { n: 4, alt: "Pianta dell'appartamento", didascalia: "Pianta disegnata durante la visita" },
              ].map((foto) => ({ src: `/kit/foto/${foto.n}`, alt: foto.alt, didascalia: foto.didascalia, larghezza: 800, altezza: 600 }))}
            />
          </Sezione>
        ) : null}

        {scheda === "cronologia" ? (
          <Sezione titolo="Cronologia">
            <ol className={stili.cronologia}>
              {cronologiaDi(immobile).map((evento) => (
                <li key={evento.quando}>
                  <Data valore={evento.quando} formato="data-ora" className={stili.quando} />
                  <p>{evento.cosa}</p>
                  <p className="grigio piccolo">{evento.chi}</p>
                </li>
              ))}
            </ol>
          </Sezione>
        ) : null}

        <Avviso tipo="info" titolo="Pagina modello">
          Le schede del modulo vero sono sottocartelle (/mercato/{immobile.codice}/conti); qui sono un parametro per restare in una pagina sola.
        </Avviso>
      </Pila>
    </>
  );
}
