// «Aggiorna le stime» a ogni rendiconto: i campi partono dalle stime in vigore, si cambia quello
// che è cambiato e si salva con la data del rendiconto. Ogni voce scritta è una riga nuova; sotto,
// lo storico completo (all'avvio e aggiornamenti), dalla più recente. La stima all'avvio non cambia.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { schedaPosizione } from "@/server/moduli/investitori";
import { Assente, Avviso, Data, EtichettaStato, IntestazionePagina, Pulsante, Sezione, Tabella, type Colonna } from "@/ui";
import { ModuloStime } from "../../ModuloStime";
import { ValoreStima } from "../../../parti";
import { DESCRIZIONE_VOCI, NOMI_FORMULE, storicoStime, valoriModuloStime, VOCI_PER_FORMULA, type Stima } from "../../../valori";
import stili from "../../../investitori.module.css";

export const metadata: Metadata = { title: "Stime della posizione" };

const COLONNE_STORICO: Colonna<Stima>[] = [
  {
    chiave: "voce",
    titolo: "Voce",
    principale: true,
    cella: (s) => (
      <span className={stili.formula}>
        {DESCRIZIONE_VOCI[s.voce].etichetta}
        {s.nota ? <span className={stili.dettagli}>{s.nota}</span> : null}
      </span>
    ),
  },
  { chiave: "peggiore", titolo: "Peggiore", tipo: "numero", cella: (s) => <ValoreStima voce={s.voce} valore={s.peggiore} /> },
  { chiave: "target", titolo: "Target", tipo: "numero", cella: (s) => <ValoreStima voce={s.voce} valore={s.target} /> },
  { chiave: "dal", titolo: "Valida dal", larghezza: "stretta", cella: (s) => <Data valore={s.validaDal} /> },
  {
    chiave: "tipo",
    titolo: "Quando",
    telefono: "testa",
    larghezza: "stretta",
    cella: (s) => (s.avvio ? <EtichettaStato tono="neutro">All&apos;avvio</EtichettaStato> : <EtichettaStato tono="spento">Aggiornata</EtichettaStato>),
  },
  { chiave: "chi", titolo: "Scritta da", cella: (s) => s.scrittaDa ?? <Assente /> },
  { chiave: "il", titolo: "Scritta il", larghezza: "stretta", cella: (s) => <Data valore={s.creatoIl} formato="data-ora" /> },
];

export default async function PaginaStime({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const scheda = await schedaPosizione(utente, id);
  if (!scheda) notFound();
  const p = scheda.posizione;
  const base = `/investitori/posizioni/${p.id}`;
  const oggi = dataIso(adesso());
  const voci = VOCI_PER_FORMULA[p.formula];
  const storico = storicoStime(scheda.stime);

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Soci e investitori", href: "/investitori" },
          { etichetta: p.contattoNome, href: `/investitori/${p.contattoId}` },
          { etichetta: `Posizione in ${p.operazioneCodice}`, href: base },
        ]}
        titolo="Aggiorna le stime"
        sottotitolo={`${p.contattoNome} in ${p.operazioneCodice} · ${NOMI_FORMULE[p.formula]}`}
      />
      <div className={stili.pagina}>
        {p.stato === "bozza" ? (
          <Avviso
            tipo="info"
            titolo="Prima si firma"
            azioni={
              <Pulsante href={`${base}/firma`} variante="secondario">
                Firma la posizione
              </Pulsante>
            }
          >
            Alla firma si scrive la stima all&apos;avvio, con tutte le voci. Poi, a ogni rendiconto, si aggiornano qui.
          </Avviso>
        ) : (
          <ModuloStime
            modo="aggiorna"
            posizioneId={p.id}
            formula={p.formula}
            voci={voci}
            iniziali={{ data: oggi, ...valoriModuloStime(voci, scheda.stimeInVigore) }}
            oggi={oggi}
            annulla={base}
          />
        )}

        <Sezione titolo="Storico delle stime" id="storico" descrizione="Tutte le stime scritte, dalla più recente: quelle all'avvio non cambiano mai.">
          <Tabella
            didascalia={`Storico delle stime della posizione di ${p.contattoNome} in ${p.operazioneCodice}`}
            colonne={COLONNE_STORICO}
            righe={storico}
            chiave={(s) => s.id}
            densa
            vuoto={<p className={stili.legenda}>Nessuna stima scritta: la prima è quella all&apos;avvio, alla firma.</p>}
          />
        </Sezione>
      </div>
    </>
  );
}
