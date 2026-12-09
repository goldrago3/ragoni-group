// Le Chiamate: gli immobili «Da chiamare» della Pipeline raggruppati per contatto, perché una
// telefonata all'agenzia li copre tutti. Chi ha più immobili viene prima; quelli senza contatto
// stanno in fondo (chi chiamare va ancora trovato). Il telefono è un collegamento tel: da toccare
// e dopo la chiamata lo stato si cambia dal menu della riga, senza lasciare la pagina.
import type { Metadata } from "next";
import Link from "next/link";
import { adesso, dataIso } from "@/lib/formato";
import { comeUtente, richiediInterno } from "@/server/contesto";
import { chiamate, riepilogoPipeline, type GruppoChiamate, type RigaChiamata } from "@/server/moduli/mercato";
import { gruppiDiEsempio } from "@/server/parametri";
import {
  DataRelativa,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  Numero,
  Pila,
  Pulsante,
  Superficie,
  TESTO_STIMA,
  Vuoto,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../../_parti/NomeImmobile";
import { Telefono } from "../../_parti/Telefono";
import { Email, MenuAnnuncio, SchedeMercato } from "../parti";
import { collegamentoEsterno, giudizioPrezzo, NOMI_CATEGORIE, sitoDi } from "../valori";
import stili from "../mercato.module.css";

export const metadata: Metadata = { title: "Chiamate" };

const PERCORSO = "/mercato/chiamate";

function quantiImmobili(n: number): string {
  return n === 1 ? "1 immobile da chiamare" : `${n} immobili da chiamare`;
}

function RigaImmobile({ riga, oggi }: { riga: RigaChiamata; oggi: string }) {
  const giudizio = giudizioPrezzo(riga.prezzo, riga.offertaMax, riga.prezzoLimite);
  const link = collegamentoEsterno(riga.link);
  return (
    <li>
      <div className={stili.voceChiamata}>
        <NomeImmobile beneId={riga.beneId} codice={riga.codice} nome={riga.nome} />
        <p className={stili.datiChiamata}>
          <span>
            Prezzo richiesto <Importo valore={riga.prezzo} decimali={0} tono={giudizio.tono} descrizione={giudizio.parola ?? undefined} />
          </span>
          {riga.mq !== null ? (
            <span>
              <Superficie mq={riga.mq} />
            </span>
          ) : null}
          {riga.categoria ? <span className={stili.etichettaCategoria}>{NOMI_CATEGORIE[riga.categoria]}</span> : null}
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer">
              {sitoDi(link)}
              <span className="solo-lettori"> (annuncio, si apre in un&apos;altra finestra)</span>
            </a>
          ) : null}
        </p>
        {riga.prossimaMossa || riga.quando ? (
          <p className={stili.mossa}>
            {riga.prossimaMossa ?? "Prossima mossa"}
            {riga.quando ? (
              <>
                {" · "}
                <DataRelativa valore={riga.quando} tipo="scadenza" oggi={oggi} />
              </>
            ) : null}
          </p>
        ) : null}
      </div>
      <MenuAnnuncio beneId={riga.beneId} codice={riga.codice} stato="da_chiamare" torna={PERCORSO} />
    </li>
  );
}

function GruppoContatto({ gruppo, indice, oggi }: { gruppo: GruppoChiamate; indice: number; oggi: string }) {
  const { contatto, immobili } = gruppo;
  const idTitolo = `chiamata-${indice}`;
  return (
    <section aria-labelledby={idTitolo} className={stili.gruppo}>
      <div className={stili.testaGruppo}>
        <div className={stili.chi}>
          <h2 id={idTitolo} className={stili.chiNome}>
            {contatto ? <Link href={`/rubrica/${contatto.id}`}>{contatto.nome}</Link> : "Senza contatto"}
          </h2>
          {contatto?.azienda ? <span className={stili.dettagli}>{contatto.azienda}</span> : null}
          <span className={stili.dettagli}>{quantiImmobili(immobili.length)}</span>
        </div>
        {contatto ? (
          <div className={stili.recapiti}>
            {contatto.telefono ? (
              <Telefono numero={contatto.telefono} grande className={stili.chiama} />
            ) : (
              <span className={stili.dettagli}>
                Nessun telefono in rubrica: <Link href={`/rubrica/${contatto.id}`}>aggiungilo</Link>
              </span>
            )}
            <Email indirizzo={contatto.email} />
          </div>
        ) : (
          <p className={stili.dettagli}>Chi chiamare va ancora trovato: scrivilo nell&apos;annuncio (menu della riga, «Modifica annuncio»).</p>
        )}
      </div>
      <ul className={stili.immobiliGruppo}>
        {immobili.map((riga) => (
          <RigaImmobile key={riga.annuncioId} riga={riga} oggi={oggi} />
        ))}
      </ul>
    </section>
  );
}

export default async function PaginaChiamate({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const oggi = dataIso(adesso());
  const [gruppi, riepilogo, esempio] = await Promise.all([chiamate(utente), riepilogoPipeline(utente, oggi), comeUtente(utente, gruppiDiEsempio)]);

  const immobili = gruppi.reduce((somma, gruppo) => somma + gruppo.immobili.length, 0);
  const contatti = gruppi.filter((gruppo) => gruppo.contatto !== null).length;
  const senzaContatto = gruppi.find((gruppo) => gruppo.contatto === null)?.immobili.length ?? 0;

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Mercato libero" }]}
        titolo="Chiamate"
        sottotitolo="Gli immobili «Da chiamare», raggruppati per contatto: una telefonata li copre tutti."
        azionePrincipale={
          <Pulsante href="/mercato/nuovo" icona="piu">
            Nuovo annuncio
          </Pulsante>
        }
      >
        <SchedeMercato attiva={PERCORSO} conteggi={{ pipeline: riepilogo.inPipeline, chiamate: riepilogo.daChiamare, archivio: riepilogo.archiviati }} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {immobili === 0 ? (
          <Vuoto
            titolo="Nessuno da chiamare"
            azione={
              <Pulsante href="/mercato" variante="secondario">
                Apri la Pipeline
              </Pulsante>
            }
          >
            Qui compaiono gli immobili nello stato «Da chiamare», raggruppati per agenzia o proprietario. Dopo la chiamata lo stato si cambia dal menu della
            riga.
          </Vuoto>
        ) : (
          <Pila spazio="sezioni">
            <GruppoKpi etichetta="Le chiamate in numeri">
              <Kpi etichetta="Immobili da chiamare" valore={<Numero valore={immobili} />} />
              <Kpi etichetta="Contatti da sentire" valore={<Numero valore={contatti} />} nota="Una telefonata per contatto" />
              <Kpi
                etichetta="Senza contatto"
                valore={<Numero valore={senzaContatto} />}
                tono={senzaContatto > 0 ? "attenzione" : "neutro"}
                giudizio={senzaContatto > 0 ? "da trovare" : undefined}
                nota="Annunci senza agenzia né proprietario"
              />
            </GruppoKpi>

            <div className={stili.gruppi}>
              {gruppi.map((gruppo, indice) => (
                <GruppoContatto key={gruppo.contatto?.id ?? "senza-contatto"} gruppo={gruppo} indice={indice} oggi={oggi} />
              ))}
            </div>

            <div className={stili.legenda}>
              <p>
                Il segno accanto al prezzo richiesto lo confronta con i conti dell&apos;immobile: entro l&apos;offerta max, tra offerta max e prezzo limite, oltre
                il prezzo limite. Offerta max e prezzo limite: {TESTO_STIMA.toLowerCase()}.
                {esempio.length > 0 ? ` Attenzione: i parametri in vigore sono ancora di esempio (${esempio.join(", ")}).` : null}
              </p>
            </div>
          </Pila>
        )}
      </div>
    </>
  );
}
