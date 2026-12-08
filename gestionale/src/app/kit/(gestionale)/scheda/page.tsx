// PAGINA MODELLO: scheda di dettaglio con schede (tab come collegamenti), indicatori, dati e conti.
// Da copiare per le schede dei moduli (immobile, lotto, operazione, cantiere). Ogni scheda è un
// indirizzo diverso (?scheda=conti): nel modulo vero diventano sottocartelle (/mercato/[codice]/conti).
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
  parametro,
  parametroTra,
  type Colonna,
  type Flash,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { archiviaDiProva, caricaDiProva } from "../../azioni";
import { COSTI_ML031, DOCUMENTI_ML031, giorno, PIPELINE, STATI_PIPELINE, type Documento, type VoceCosto } from "../../dati";
import { soloKit } from "../../guardia";
import stili from "./scheda.module.css";

export const metadata: Metadata = { title: "Scheda immobile" };

const PERCORSO = "/kit/scheda";
const SCHEDE = ["riepilogo", "conti", "documenti", "sopralluoghi", "cronologia"] as const;
type NomeScheda = (typeof SCHEDE)[number];

const MESSAGGI: Record<string, Flash> = {
  offerta: { tipo: "successo", testo: "Offerta registrata." },
};

// Conto economico al prezzo richiesto: nel modulo vero arriva dal motore dei conti (src/conti).
const RIVENDITA = 275_000;
const COSTI_TOTALI = COSTI_ML031.reduce((somma, costo) => somma + costo.importo, 0);
const MARGINE = RIVENDITA - COSTI_TOTALI;
const IMPOSTE = Math.round(MARGINE * 0.279);
const UTILE = MARGINE - IMPOSTE;
const MESI = 8;
const ROI_ANNUO = (UTILE / COSTI_TOTALI) * (12 / MESI);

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
  const soglieRoi = { obiettivo: 0.25, limite: 0.15, meglio: "alto" } as const;

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Mercato libero", href: "/kit/pipeline" },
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
            { etichetta: "Documenti", href: indirizzoScheda("documenti"), conteggio: DOCUMENTI_ML031.length },
            { etichetta: "Sopralluoghi", href: indirizzoScheda("sopralluoghi"), conteggio: 2 },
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
                tono={immobile.limite !== null && immobile.prezzo > immobile.limite ? "negativo" : "attenzione"}
                giudizio={immobile.limite !== null && immobile.prezzo > immobile.limite ? "oltre il limite" : "tra max e limite"}
                nota={<>Limite <Importo valore={immobile.limite} decimali={0} /></>}
              />
              <Kpi etichetta="Prezzo max" valore={<Importo valore={immobile.max} decimali={0} />} nota="Per il ROI obiettivo del 25%" />
              <Kpi
                etichetta="ROI annualizzato"
                valore={<Percentuale frazione={ROI_ANNUO} decimali={1} />}
                tono="negativo"
                giudizio="sotto il minimo del 15%"
                nota="Al prezzo richiesto, in 8 mesi"
              />
              <Kpi etichetta="Utile netto" valore={<Importo valore={UTILE} decimali={0} />} nota="Dopo le imposte" stima />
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
                    <Dato termine="Piano">{immobile.piano}, con ascensore</Dato>
                    <Dato termine="Stato">Da ristrutturare</Dato>
                    <Dato termine="Classe energetica">G</Dato>
                    <Dato termine="Anno di costruzione" numero>
                      1962
                    </Dato>
                    <Dato termine="Fonte" nota={<>Annuncio visto il <Data valore={giorno(-12)} /></>}>
                      {immobile.fonte}
                    </Dato>
                    <Dato termine="Referente">Agenzia Campione, sig.ra Melis</Dato>
                    <Dato termine="Note" largo>
                      Infissi originali, impianto elettrico da rifare. Il proprietario tratta: ha già comprato un&apos;altra casa.
                    </Dato>
                  </ElencoDati>
                </Sezione>

                <Sezione titolo="Conto economico stimato" descrizione="Al prezzo richiesto, con i parametri di esempio. Le cifre vengono dal motore dei conti." azioni={<EtichettaStima />}>
                  <ElencoDati>
                    <Dato termine="Rivendita stimata" numero>
                      <Importo valore={RIVENDITA} decimali={0} />
                    </Dato>
                    <Dato termine="Costi totali" numero nota="Acquisto, lavori, vendita e gestione: vedi Conti">
                      <Importo valore={-COSTI_TOTALI} decimali={0} />
                    </Dato>
                    <Dato termine="Margine lordo" numero>
                      <Importo valore={MARGINE} decimali={0} />
                    </Dato>
                    <Dato termine="Imposte stimate" numero nota="IRES e IRAP sul margine">
                      <Importo valore={-IMPOSTE} decimali={0} />
                    </Dato>
                    <Dato termine="Utile netto stimato" numero totale>
                      <Importo valore={UTILE} decimali={0} />
                    </Dato>
                    <Dato termine="ROI annualizzato" numero nota="Obiettivo 25%, minimo 15%">
                      <Percentuale frazione={ROI_ANNUO} decimali={1} soglie={soglieRoi} />
                    </Dato>
                  </ElencoDati>
                </Sezione>
              </Pila>

              <Pila spazio="largo">
                <Riquadro titolo="Prossime scadenze">
                  <ul className={stili.scadenze}>
                    <li>
                      <span>Risposta del venditore alla proposta</span>
                      <DataRelativa valore={giorno(2)} tipo="scadenza" />
                    </li>
                    <li>
                      <span>Sopralluogo con l&apos;impresa</span>
                      <DataRelativa valore={giorno(6)} tipo="scadenza" />
                    </li>
                    <li>
                      <span>Visura ipotecaria</span>
                      <DataRelativa valore={giorno(-1)} tipo="scadenza" />
                    </li>
                  </ul>
                </Riquadro>
                <Riquadro titolo="Documenti per il rogito" piede={<Link href={indirizzoScheda("documenti")}>Vai ai documenti</Link>}>
                  <BarraAvanzamento etichetta="Documenti raccolti" valore={5} massimo={8} testo="5 di 8" nota="Mancano APE, certificato di agibilità e delibere condominiali." />
                </Riquadro>
                <Riquadro titolo="Sopralluogo del 2 dicembre" variante="carta">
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
              </Pila>
            </Colonne>
          </>
        ) : null}

        {scheda === "conti" ? (
          <>
            <Sezione titolo="Costi previsti" descrizione="Ogni voce del conto economico, al prezzo richiesto." azioni={<EtichettaStima />}>
              <Tabella
                didascalia={`Costi previsti per ${immobile.codice}`}
                colonne={COLONNE_COSTI}
                righe={COSTI_ML031}
                chiave={(costo) => costo.voce}
                totali={{ importo: <Importo valore={COSTI_TOTALI} decimali={0} /> }}
                etichettaTotali="Totale costi"
              />
            </Sezione>
            <Sezione titolo="Dove vanno i soldi">
              <GraficoBarre
                titolo="Costi per categoria, in euro"
                formato="euro-intero"
                dati={["Acquisto", "Lavori", "Vendita", "Gestione"].map((categoria) => ({
                  etichetta: categoria,
                  valore: COSTI_ML031.filter((costo) => costo.categoria === categoria).reduce((somma, costo) => somma + costo.importo, 0),
                }))}
                nota="Somma delle voci della tabella sopra."
              />
            </Sezione>
          </>
        ) : null}

        {scheda === "documenti" ? (
          <>
            <Sezione titolo="Documenti">
              <Tabella
                didascalia={`Documenti di ${immobile.codice}`}
                colonne={COLONNE_DOCUMENTI}
                righe={DOCUMENTI_ML031}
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

        {scheda === "sopralluoghi" ? (
          <Sezione titolo="Sopralluogo del 2 dicembre" descrizione="Foto scattate dal telefono con la pagina Sopralluogo.">
            <Galleria
              etichetta="Foto del sopralluogo del 2 dicembre"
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
              {[
                { quando: `${giorno(-1)}T17:40:00+01:00`, cosa: "Proposta d'acquisto a 170.000 € inviata all'agenzia", chi: "Giulia Serra" },
                { quando: `${giorno(-2)}T10:15:00+01:00`, cosa: "Stato cambiato da «Visitato» a «In trattativa»", chi: "Giulia Serra" },
                { quando: `${giorno(-5)}T16:30:00+01:00`, cosa: "Sopralluogo con 12 foto e 3 note", chi: "Luca Pisano" },
                { quando: `${giorno(-12)}T09:05:00+01:00`, cosa: "Immobile inserito da annuncio Idealista", chi: "Importazione" },
              ].map((evento) => (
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
          Le schede del modulo vero sono sottocartelle (/mercato/ML-031/conti); qui sono un parametro per restare in una pagina sola.
        </Avviso>
      </Pila>
    </>
  );
}
