"use client";
// I moduli dei preventivi: i dati del preventivo (impresa, numero, data, totale, stato) e le
// sue voci, una per voce del computo più quelle che l'impresa aggiunge. I prezzi voce per voce
// servono al confronto tra imprese, al margine e ai SAL. Client per useActionState e per
// vedere gli importi mentre si scrive (li ricalcola comunque il server).
import { useActionState, useState, type ReactNode } from "react";
import { formatoEuro, formatoNumero, leggiNumero } from "@/lib/formato";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, Campo, CampoData, CampoImporto, CampoNumero, Casella, GrigliaCampi, Pulsante, Selezione, type Opzione } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { NOMI_STATI_PREVENTIVO, STATI_PREVENTIVO } from "../_lib/nomi";
import { salvaPreventivoAzione, salvaVociPreventivoAzione } from "../azioni";
import { NOMI_CAMPI_PREVENTIVO, NOMI_CAMPI_VOCI_PREVENTIVO, nomiConRighe } from "../tipi";
import stili from "../cantieri.module.css";

const OPZIONI_STATI: Opzione[] = STATI_PREVENTIVO.map((s) => ({ valore: s, etichetta: NOMI_STATI_PREVENTIVO[s].etichetta }));

export interface ModuloPreventivoProps {
  cantiereId: string;
  preventivoId?: string;
  imprese: readonly Opzione[];
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
}

export function ModuloPreventivo({ cantiereId, preventivoId, imprese, iniziali, annulla }: ModuloPreventivoProps) {
  const [stato, invia, inAttesa] = useActionState(salvaPreventivoAzione, STATO_VUOTO);
  const v = stato.valori ?? iniziali;
  const e = stato.errori ?? {};
  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="cantiereId" value={cantiereId} />
      {preventivoId ? <input type="hidden" name="preventivoId" value={preventivoId} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_PREVENTIVO} />
      <GrigliaCampi>
        <Selezione
          id={idCampo("impresaId")}
          etichetta="Impresa"
          nome="impresaId"
          vuota={imprese.length > 0 ? "Scegli l'impresa" : "Nessuna impresa in rubrica"}
          opzioni={imprese}
          defaultValue={v.impresaId ?? ""}
          errore={e.impresaId}
          aiuto="Le imprese e gli impiantisti della rubrica."
          required
        />
        <Campo id={idCampo("numero")} etichetta="Numero del preventivo" nome="numero" larghezza="terzo" defaultValue={v.numero} errore={e.numero} maxLength={40} facoltativo />
        <CampoData id={idCampo("data")} etichetta="Data" nome="data" defaultValue={v.data} errore={e.data} facoltativo />
        <Selezione id={idCampo("stato")} etichetta="Stato" nome="stato" larghezza="terzo" opzioni={OPZIONI_STATI} defaultValue={v.stato ?? "richiesto"} errore={e.stato} />
        <CampoImporto
          id={idCampo("importo")}
          etichetta="Totale IVA esclusa"
          nome="importo"
          larghezza="meta"
          defaultValue={v.importo}
          errore={e.importo}
          placeholder="Es. 95.000"
          aiuto="Il totale dichiarato dall'impresa. Serve quando il preventivo è ricevuto o scelto."
          facoltativo
        />
        <Casella
          id={idCampo("visibileCliente")}
          etichetta="Visibile al cliente"
          nome="visibileCliente"
          defaultChecked={v.visibileCliente === "1"}
          errore={e.visibileCliente}
          aiuto="Il cliente vede impresa, totale, stato e note nella sua area."
        />
        <AreaTesto
          id={idCampo("note")}
          etichetta="Note"
          nome="note"
          righe={3}
          defaultValue={v.note}
          errore={e.note}
          maxLength={2000}
          aiuto="Le legge anche l'impresa e, se il preventivo è visibile, il cliente: niente note interne."
          facoltativo
        />
      </GrigliaCampi>
      <BarraAzioni nota="I campi senza «(facoltativo)» sono obbligatori.">
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : preventivoId ? "Salva il preventivo" : "Aggiungi il preventivo"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}

// ─── Voci del preventivo ────────────────────────────────────────────────────────────────

export interface RigaPreventivoIniziale {
  /** La voce del preventivo, se c'è già. */
  id?: string;
  /** La voce del computo a cui corrisponde: descrizione e unità vengono da lì. */
  computoVoceId?: string;
  categoria?: string;
  descrizione: string;
  unitaMisura: string;
  quantita: string;
  prezzoUnitario: string;
  importo: string;
}

function prodotto(quantita: string, prezzo: string): number | null {
  const q = leggiNumero(quantita);
  const p = leggiNumero(prezzo);
  return q !== null && p !== null ? Math.round(q * p * 100) / 100 : null;
}

/** L'importo della riga: quello scritto, oppure quantità per prezzo. */
function importoRiga(r: { quantita: string; prezzoUnitario: string; importo: string }): number | null {
  return r.importo.trim() !== "" ? leggiNumero(r.importo) : prodotto(r.quantita, r.prezzoUnitario);
}

function Solo({ children }: { children: ReactNode }) {
  return <span className="solo-lettori">{children}</span>;
}

export interface ModuloVociPreventivoProps {
  cantiereId: string;
  preventivoId: string;
  /** Le voci del computo (con i prezzi dell'impresa, se ci sono) e le altre voci del preventivo. */
  righe: readonly RigaPreventivoIniziale[];
  /** Righe vuote in fondo, per le voci che l'impresa aggiunge. */
  vuote?: number;
  /** Il totale dichiarato, per confrontarlo con la somma delle voci. */
  dichiarato: number;
  annulla: string;
}

export function ModuloVociPreventivo({ cantiereId, preventivoId, righe: iniziali, vuote = 3, dichiarato, annulla }: ModuloVociPreventivoProps) {
  const [stato, invia, inAttesa] = useActionState(salvaVociPreventivoAzione, STATO_VUOTO);
  const e = stato.errori ?? {};
  const [righe, setRighe] = useState(() => [
    ...iniziali.map((r) => ({ ...r, togli: false })),
    ...Array.from({ length: vuote }, () => ({ descrizione: "", unitaMisura: "", quantita: "", prezzoUnitario: "", importo: "", togli: false }) as RigaPreventivoIniziale & { togli: boolean }),
  ]);
  const cambia = (indice: number, nome: keyof RigaPreventivoIniziale | "togli", valore: string | boolean) =>
    setRighe((prima) => prima.map((r, i) => (i === indice ? { ...r, [nome]: valore } : r)));
  const totale = righe.reduce((somma, r) => (r.togli ? somma : somma + (importoRiga(r) ?? 0)), 0);

  return (
    <form action={invia} noValidate className={stili.moduloLargo}>
      <input type="hidden" name="cantiereId" value={cantiereId} />
      <input type="hidden" name="preventivoId" value={preventivoId} />
      <RiepilogoErrori stato={stato} nomi={nomiConRighe(NOMI_CAMPI_VOCI_PREVENTIVO, e)} />
      <p className={stili.nota}>
        Scrivi il prezzo unitario dell&apos;impresa (IVA esclusa) per ogni voce del computo che ha prezzato: l&apos;importo è quantità per prezzo, oppure
        scrivilo tu se l&apos;impresa dà un prezzo a corpo. Le voci senza prezzo non si salvano.
      </p>
      <ol className={stili.righe}>
        {righe.map((r, i) => {
          const daComputo = Boolean(r.computoVoceId);
          const calcolato = importoRiga(r);
          const nomeRiga = r.descrizione || `voce ${i + 1}`;
          return (
            <li key={r.id ?? `${r.computoVoceId ?? "nuova"}-${i}`} className={stili.riga}>
              <div className={stili.rigaVoce}>
                <input type="hidden" name="id" value={r.id ?? ""} />
                <input type="hidden" name="computoVoceId" value={r.computoVoceId ?? ""} />
                {daComputo ? (
                  <>
                    <input type="hidden" name="descrizione" value={r.descrizione} />
                    <input type="hidden" name="unitaMisura" value={r.unitaMisura} />
                    <span className={stili.rigaTitolo}>{r.descrizione}</span>
                    <span className={stili.rigaDettaglio}>
                      {r.categoria ? `${r.categoria} · ` : ""}
                      {r.unitaMisura}
                    </span>
                  </>
                ) : (
                  <GrigliaCampi>
                    <Campo
                      id={idCampo(`descrizione.${i}`)}
                      etichetta="Voce fuori computo"
                      nome="descrizione"
                      larghezza="due-terzi"
                      value={r.descrizione}
                      onChange={(evento) => cambia(i, "descrizione", evento.target.value)}
                      errore={e[`descrizione.${i}`]}
                      maxLength={1000}
                      facoltativo
                    />
                    <Campo
                      id={idCampo(`unitaMisura.${i}`)}
                      etichetta={
                        <>
                          Unità<Solo> di {nomeRiga}</Solo>
                        </>
                      }
                      nome="unitaMisura"
                      larghezza="terzo"
                      value={r.unitaMisura}
                      onChange={(evento) => cambia(i, "unitaMisura", evento.target.value)}
                      errore={e[`unitaMisura.${i}`]}
                      maxLength={12}
                      facoltativo
                    />
                  </GrigliaCampi>
                )}
                {r.id ? (
                  <Casella
                    etichetta={
                      <>
                        Togli la voce<Solo> {nomeRiga}</Solo>
                      </>
                    }
                    nome="togli"
                    valore={r.id}
                    checked={r.togli}
                    onChange={(evento) => cambia(i, "togli", evento.target.checked)}
                  />
                ) : null}
              </div>
              <CampoNumero
                id={idCampo(`quantita.${i}`)}
                etichetta={
                  <>
                    Quantità<Solo> di {nomeRiga}</Solo>
                  </>
                }
                nome="quantita"
                value={r.quantita}
                onChange={(evento) => cambia(i, "quantita", evento.target.value)}
                errore={e[`quantita.${i}`]}
              />
              <CampoImporto
                id={idCampo(`prezzoUnitario.${i}`)}
                etichetta={
                  <>
                    Prezzo unitario<Solo> di {nomeRiga}</Solo>
                  </>
                }
                nome="prezzoUnitario"
                value={r.prezzoUnitario}
                onChange={(evento) => cambia(i, "prezzoUnitario", evento.target.value)}
                errore={e[`prezzoUnitario.${i}`]}
              />
              <CampoImporto
                id={idCampo(`importo.${i}`)}
                etichetta={
                  <>
                    Importo<Solo> di {nomeRiga}</Solo>
                  </>
                }
                nome="importo"
                value={r.importo}
                onChange={(evento) => cambia(i, "importo", evento.target.value)}
                errore={e[`importo.${i}`]}
                placeholder={(() => {
                  const p = prodotto(r.quantita, r.prezzoUnitario);
                  return p === null ? "" : formatoNumero(p, { decimali: 2, minimiDecimali: 0 });
                })()}
              />
              <p className={stili.rigaDettaglio} aria-live="polite">
                {r.togli ? "Da togliere" : calcolato === null ? "Senza prezzo" : `= ${formatoEuro(calcolato)}`}
              </p>
            </li>
          );
        })}
      </ol>
      <p className={stili.totaleRighe}>
        <span>Somma delle voci</span>
        <span className="cifre">{formatoEuro(Math.round(totale * 100) / 100)}</span>
      </p>
      <p className={stili.nota}>Totale dichiarato dall&apos;impresa: {formatoEuro(dichiarato)}.</p>
      <Casella
        etichetta="Il totale del preventivo diventa la somma delle voci"
        nome="aggiornaTotale"
        defaultChecked={dichiarato === 0}
        aiuto="Lascia vuota la casella se il totale dichiarato comprende sconti o voci non dettagliate."
      />
      <BarraAzioni>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva le voci"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
