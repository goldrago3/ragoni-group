// La check list documentale della scheda (ancora #checklist): le voci divise nelle sei sezioni,
// ognuna con stato, data, chi la fornisce, documento e note. Lo stato si cambia con un tocco
// (anche dal telefono); le voci tipiche di una sezione, o di tutte, si creano con un comando che
// si può ripetere senza doppioni.
import Link from "next/link";
import type { VoceChecklist } from "@/server/moduli/immobili";
import { Assente, BarraAvanzamento, Data, EtichettaStato, MenuAzioni, Pulsante, Sezione, VoceAzione, Vuoto } from "@/ui";
import { cambiaStatoVoceAzione, vociTipicheAzione } from "../azioni";
import {
  avanzamentoChecklist,
  NOMI_SEZIONI,
  NOMI_STATI_VOCE,
  SEZIONI,
  STATI_VOCE,
  TONI_STATI_VOCE,
  VOCI_TIPICHE,
  type Sezione as NomeSezione,
} from "../valori";
import stili from "../scheda.module.css";

const TOTALE_TIPICHE = SEZIONI.reduce((somma, sezione) => somma + VOCI_TIPICHE[sezione].length, 0);

/** Il comando «voci tipiche»: di una sezione, oppure di tutte (senza `sezione`). */
function VociTipiche({ beneId, sezione, children, variante = "filo" }: { beneId: string; sezione?: NomeSezione; children: string; variante?: "filo" | "principale" }) {
  return (
    <form action={vociTipicheAzione} className={stili.comandoInLinea}>
      <input type="hidden" name="bene" value={beneId} />
      {sezione ? <input type="hidden" name="sezione" value={sezione} /> : null}
      <Pulsante type="submit" variante={variante} dimensione={variante === "filo" ? "piccolo" : "normale"} icona="piu">
        {children}
      </Pulsante>
    </form>
  );
}

function RigaVoce({ beneId, voce }: { beneId: string; voce: VoceChecklist }) {
  return (
    <li className={stili.voce}>
      <div>
        <div className={stili.testaVoce}>
          <span className={stili.nomeVoce}>{voce.voce}</span>
          <EtichettaStato tono={TONI_STATI_VOCE[voce.stato]}>{NOMI_STATI_VOCE[voce.stato]}</EtichettaStato>
        </div>
        <p className={stili.datiVoce}>
          <span>
            Data: {voce.data ? <Data valore={voce.data} /> : <Assente />}
          </span>
          <span>Chi la fornisce: {voce.fornitoreNome ?? voce.fornitore ?? <Assente />}</span>
          {voce.documentoId ? (
            <span>
              Documento:{" "}
              <Link href={`/documenti/${voce.documentoId}/apri`} prefetch={false}>
                {voce.documentoTitolo ?? "apri"}
              </Link>
            </span>
          ) : null}
        </p>
        {voce.note ? <p className={stili.notaVoce}>{voce.note}</p> : null}
      </div>
      <div className={stili.comandiVoce}>
        <form action={cambiaStatoVoceAzione} className={stili.comandoInLinea}>
          <input type="hidden" name="idVoce" value={voce.id} />
          <input type="hidden" name="bene" value={beneId} />
          <MenuAzioni etichetta="Cambia stato">
            {STATI_VOCE.filter((s) => s !== voce.stato).map((s) => (
              <VoceAzione key={s} type="submit" name="stato" value={s}>
                {NOMI_STATI_VOCE[s]}
              </VoceAzione>
            ))}
          </MenuAzioni>
        </form>
        <Pulsante href={`/immobili/${beneId}/checklist/${voce.id}`} variante="filo" dimensione="piccolo" icona="matita">
          Modifica<span className="solo-lettori"> «{voce.voce}»</span>
        </Pulsante>
      </div>
    </li>
  );
}

function GruppoVoci({ beneId, sezione, voci }: { beneId: string; sezione: NomeSezione; voci: VoceChecklist[] }) {
  const { chiuse } = avanzamentoChecklist(voci);
  const idTitolo = `checklist-${sezione}`;
  return (
    <section aria-labelledby={idTitolo} className={stili.gruppoVoci}>
      <div className={stili.testaGruppo}>
        <h3 id={idTitolo} className={stili.titoloGruppo}>
          {NOMI_SEZIONI[sezione]}{" "}
          {voci.length > 0 ? (
            <span className={stili.conteggio}>
              {chiuse} di {voci.length} chiuse
            </span>
          ) : null}
        </h3>
        <div className={stili.comandi}>
          <Pulsante href={`/immobili/${beneId}/checklist/nuova?sezione=${sezione}`} variante="filo" dimensione="piccolo" icona="piu">
            Aggiungi voce<span className="solo-lettori"> in {NOMI_SEZIONI[sezione]}</span>
          </Pulsante>
          <VociTipiche beneId={beneId} sezione={sezione}>
            Voci tipiche
          </VociTipiche>
        </div>
      </div>
      {voci.length === 0 ? (
        <p className={stili.vuotoGruppo}>Nessuna voce: aggiungila a mano o con le voci tipiche della sezione.</p>
      ) : (
        <ul className={stili.voci}>
          {voci.map((voce) => (
            <RigaVoce key={voce.id} beneId={beneId} voce={voce} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function Checklist({ beneId, voci }: { beneId: string; voci: VoceChecklist[] }) {
  const { totale, chiuse, problemi } = avanzamentoChecklist(voci);
  return (
    <Sezione
      id="checklist"
      className={stili.ancora}
      titolo="Check list documentale"
      descrizione="Catasto, urbanistica, provenienza, impianti, condominio, fiscale: chi fornisce che cosa e a che punto siamo."
      azioni={
        <Pulsante href={`/immobili/${beneId}/checklist/nuova`} variante="filo" icona="piu">
          Aggiungi voce
        </Pulsante>
      }
    >
      {totale === 0 ? (
        <Vuoto
          titolo="La check list è vuota"
          livello={3}
          azione={
            <VociTipiche beneId={beneId} variante="principale">
              Crea le voci tipiche
            </VociTipiche>
          }
        >
          Le voci tipiche sono {TOTALE_TIPICHE} documenti nelle sei sezioni, dalla visura al preliminare. Quelle che non servono si segnano «Non serve»;
          quelle che mancano si aggiungono a mano.
        </Vuoto>
      ) : (
        <div className={stili.checklist}>
          <BarraAvanzamento
            etichetta="Voci chiuse"
            valore={chiuse}
            massimo={totale}
            testo={`${chiuse} di ${totale}`}
            tono={problemi > 0 ? "negativo" : chiuse === totale ? "positivo" : "neutro"}
            nota={
              problemi > 0
                ? `${problemi === 1 ? "Una voce ha" : `${problemi} voci hanno`} un problema da guardare. Chiuse vuol dire verificate o segnate «Non serve».`
                : "Chiuse vuol dire verificate o segnate «Non serve»."
            }
          />
          {SEZIONI.map((sezione) => (
            <GruppoVoci key={sezione} beneId={beneId} sezione={sezione} voci={voci.filter((v) => v.sezione === sezione)} />
          ))}
        </div>
      )}
    </Sezione>
  );
}
