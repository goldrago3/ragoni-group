"use client";
// I moduli dei SAL. L'impresa (o un interno per lei) scrive l'avanzamento cumulato di ogni
// lavorazione: l'importo matura sul contratto (importoDaAvanzamento, lo stesso conto del
// server). Si salva in bozza o si presenta al direttore dei lavori, che approva o rimanda con
// una nota. Client per useActionState e per vedere gli importi mentre si scrive.
import { useActionState, useState, type ReactNode } from "react";
import { formatoEuro, formatoNumero, leggiNumero } from "@/lib/formato";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, Campo, CampoData, CampoImporto, CampoNumero, GrigliaCampi, Gruppo, Pulsante, Scelta } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { importoDaAvanzamento } from "../_lib/sal";
import { decidiSalAzione, ritenutaSalAzione, salvaSalAzione } from "../azioni";
import { NOMI_CAMPI_DECISIONE_SAL, NOMI_CAMPI_RITENUTA, NOMI_CAMPI_SAL, nomiConRighe } from "../tipi";
import stili from "../cantieri.module.css";

export interface RigaSalIniziale {
  computoVoceId?: string;
  categoria?: string;
  descrizione: string;
  unitaMisura?: string;
  /** Importo della voce nel contratto dell'impresa; null se non è nei suoi preventivi scelti. */
  contratto: number | null;
  /** Avanzamento già dichiarato negli altri SAL, da 0 a 100. */
  precedente: number | null;
  percentuale: string;
  importoVoce: string;
}

function Solo({ children }: { children: ReactNode }) {
  return <span className="solo-lettori">{children}</span>;
}

function percento(valore: number | null): string {
  return valore === null ? "0%" : `${formatoNumero(valore, { decimali: 2, minimiDecimali: 0 })}%`;
}

/** Quanto matura la riga: dall'avanzamento sul contratto, o l'importo scritto. */
function maturato(r: RigaSalIniziale): { importo: number | null; problema?: string } {
  const scritto = r.importoVoce.trim() !== "" ? leggiNumero(r.importoVoce) : null;
  const avanzamento = r.percentuale.trim() !== "" ? leggiNumero(r.percentuale) : null;
  if (r.computoVoceId && avanzamento !== null) {
    const esito = importoDaAvanzamento(r.contratto, r.precedente, avanzamento);
    if (!esito.ok && esito.motivo === "oltre_cento") return { importo: null, problema: "Oltre il 100%" };
    if (!esito.ok && esito.motivo === "sotto_precedente") return { importo: null, problema: `Sotto il ${percento(r.precedente)} già dichiarato` };
    if (esito.ok) return { importo: scritto ?? esito.importo };
  }
  return { importo: scritto };
}

export interface ModuloSalProps {
  cantiereId: string;
  salId?: string;
  /** Interno: prepara il SAL per l'impresa scelta, con ritenuta e note. */
  interno: boolean;
  impresa: { id: string; nome: string };
  /** In bozza, per l'impresa il numero non cambia (presenta_sal riconosce il SAL dal numero). */
  numeroFisso: boolean;
  iniziali: Readonly<Record<string, string>>;
  righe: readonly RigaSalIniziale[];
  /** Righe vuote per lavori fuori dal computo. */
  vuote?: number;
  annulla: string;
}

export function ModuloSal({ cantiereId, salId, interno, impresa, numeroFisso, iniziali, righe: inizialiRighe, vuote = 2, annulla }: ModuloSalProps) {
  const [stato, invia, inAttesa] = useActionState(salvaSalAzione, STATO_VUOTO);
  const v = stato.valori ?? iniziali;
  const e = stato.errori ?? {};
  const [righe, setRighe] = useState<RigaSalIniziale[]>(() => [
    ...inizialiRighe,
    ...Array.from({ length: vuote }, () => ({ descrizione: "", contratto: null, precedente: null, percentuale: "", importoVoce: "" })),
  ]);
  const cambia = (indice: number, nome: "descrizione" | "percentuale" | "importoVoce", valore: string) =>
    setRighe((prima) => prima.map((r, i) => (i === indice ? { ...r, [nome]: valore } : r)));
  const totale = Math.round(righe.reduce((somma, r) => somma + (maturato(r).importo ?? 0), 0) * 100) / 100;

  return (
    <form action={invia} noValidate className={stili.moduloLargo}>
      <input type="hidden" name="cantiereId" value={cantiereId} />
      {salId ? <input type="hidden" name="salId" value={salId} /> : null}
      {interno ? <input type="hidden" name="impresaId" value={impresa.id} /> : null}
      <RiepilogoErrori stato={stato} nomi={nomiConRighe(NOMI_CAMPI_SAL, e)} />

      <Gruppo legenda={`SAL di ${impresa.nome}`}>
        <GrigliaCampi>
          {numeroFisso ? (
            <>
              <input type="hidden" name="numero" value={v.numero ?? ""} />
              <p className={stili.nota}>SAL n. {v.numero}</p>
            </>
          ) : (
            <CampoNumero id={idCampo("numero")} etichetta="Numero del SAL" nome="numero" larghezza="quarto" decimali={false} defaultValue={v.numero} errore={e.numero} required />
          )}
          <CampoData id={idCampo("data")} etichetta="Data" nome="data" defaultValue={v.data} errore={e.data} required />
          <CampoData id={idCampo("periodoDal")} etichetta="Lavori dal" nome="periodoDal" defaultValue={v.periodoDal} errore={e.periodoDal} facoltativo />
          <CampoData id={idCampo("periodoAl")} etichetta="Lavori al" nome="periodoAl" defaultValue={v.periodoAl} errore={e.periodoAl} facoltativo />
        </GrigliaCampi>
      </Gruppo>

      <Gruppo
        legenda="Avanzamento delle lavorazioni"
        descrizione="Per ogni lavorazione scrivi l'avanzamento totale raggiunto (non solo quello di questo SAL): l'importo matura sul contratto. Lascia vuote le lavorazioni non toccate."
      >
        <ol className={stili.righe}>
          {righe.map((r, i) => {
            const conto = maturato(r);
            const nomeRiga = r.descrizione || `voce ${i + 1}`;
            const daComputo = Boolean(r.computoVoceId);
            const conImporto = !daComputo || r.contratto === null;
            return (
              <li key={`${r.computoVoceId ?? "altra"}-${i}`} className={stili.rigaSal}>
                <div className={stili.rigaVoce}>
                  <input type="hidden" name="computoVoceId" value={r.computoVoceId ?? ""} />
                  {daComputo ? (
                    <>
                      <input type="hidden" name="descrizione" value={r.descrizione} />
                      <span className={stili.rigaTitolo}>{r.descrizione}</span>
                      <span className={stili.rigaDettaglio}>
                        {r.contratto === null ? "Non è nei preventivi scelti: scrivi l'importo" : `Contratto ${formatoEuro(r.contratto, { decimali: 0 })}`} · già
                        dichiarato {percento(r.precedente)}
                      </span>
                    </>
                  ) : (
                    <Campo
                      id={idCampo(`descrizione.${i}`)}
                      etichetta="Lavoro fuori computo"
                      nome="descrizione"
                      value={r.descrizione}
                      onChange={(evento) => cambia(i, "descrizione", evento.target.value)}
                      errore={e[`descrizione.${i}`]}
                      maxLength={1000}
                      facoltativo
                    />
                  )}
                </div>
                {daComputo ? (
                  <CampoNumero
                    id={idCampo(`percentuale.${i}`)}
                    etichetta={
                      <>
                        Avanzamento<Solo> di {nomeRiga}</Solo>
                      </>
                    }
                    nome="percentuale"
                    suffisso="%"
                    value={r.percentuale}
                    onChange={(evento) => cambia(i, "percentuale", evento.target.value)}
                    errore={e[`percentuale.${i}`]}
                  />
                ) : (
                  <input type="hidden" name="percentuale" value="" />
                )}
                {conImporto ? (
                  <CampoImporto
                    id={idCampo(`importoVoce.${i}`)}
                    etichetta={
                      <>
                        Importo maturato<Solo> di {nomeRiga}</Solo>
                      </>
                    }
                    nome="importoVoce"
                    value={r.importoVoce}
                    onChange={(evento) => cambia(i, "importoVoce", evento.target.value)}
                    errore={e[`importoVoce.${i}`]}
                  />
                ) : (
                  <input type="hidden" name="importoVoce" value="" />
                )}
                <p className={stili.rigaDettaglio} aria-live="polite">
                  {conto.problema ?? (conto.importo === null ? "—" : `Matura ${formatoEuro(conto.importo)}`)}
                </p>
              </li>
            );
          })}
        </ol>
        <p className={stili.totaleRighe}>
          <span>Somma delle voci</span>
          <span className="cifre">{formatoEuro(totale)}</span>
        </p>
      </Gruppo>

      <GrigliaCampi>
        <CampoImporto
          id={idCampo("importo")}
          etichetta="Importo del SAL"
          nome="importo"
          larghezza="meta"
          defaultValue={v.importo}
          errore={e.importo}
          aiuto="Lascia vuoto: è la somma delle voci. Scrivilo solo se è diverso, IVA esclusa."
          facoltativo
        />
        {interno ? (
          <>
            <CampoImporto
              id={idCampo("ritenuta")}
              etichetta="Ritenuta di garanzia"
              nome="ritenuta"
              larghezza="meta"
              defaultValue={v.ritenuta}
              errore={e.ritenuta}
              aiuto="Trattenuta sul SAL fino al collaudo, se il contratto la prevede."
              facoltativo
            />
            <AreaTesto
              id={idCampo("note")}
              etichetta="Note"
              nome="note"
              righe={3}
              defaultValue={v.note}
              errore={e.note}
              maxLength={2000}
              aiuto="Le leggono l'impresa, il direttore dei lavori e il cliente: niente note interne."
              facoltativo
            />
          </>
        ) : null}
      </GrigliaCampi>

      <BarraAzioni nota="Presentato, il SAL va al direttore dei lavori e non si corregge più, a meno che lui lo rimandi.">
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" name="invio" value="bozza" variante="secondario" disabled={inAttesa}>
          Salva in bozza
        </Pulsante>
        <Pulsante type="submit" name="invio" value="presenta" disabled={inAttesa}>
          {inAttesa ? "Invio…" : "Presenta al direttore dei lavori"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}

// ─── Decisione del direttore dei lavori ─────────────────────────────────────────────────

const ESITI = [
  { valore: "approva", etichetta: "Approva il SAL", descrizione: "I lavori dichiarati sono fatti: il SAL conta nell'avanzamento e si può pagare." },
  { valore: "rimanda", etichetta: "Rimanda all'impresa", descrizione: "Qualcosa non torna: l'impresa legge la nota, corregge e ripresenta." },
];

export function ModuloDecisioneSal({ cantiereId, salId }: { cantiereId: string; salId: string }) {
  const [stato, invia, inAttesa] = useActionState(decidiSalAzione, STATO_VUOTO);
  const v = stato.valori ?? {};
  const e = stato.errori ?? {};
  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="cantiereId" value={cantiereId} />
      <input type="hidden" name="salId" value={salId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_DECISIONE_SAL} />
      <Scelta legenda="Decisione" nome="esito" opzioni={ESITI} valore={v.esito} errore={e.esito} obbligatorio />
      <AreaTesto
        id={idCampo("nota")}
        etichetta="Nota per l'impresa"
        nome="nota"
        righe={3}
        defaultValue={v.nota}
        errore={e.nota}
        maxLength={2000}
        aiuto="Obbligatoria se lo rimandi. La legge l'impresa, e il cliente nella sua area."
        facoltativo
      />
      <BarraAzioni>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Conferma la decisione"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}

// ─── Ritenuta e note (interni) ──────────────────────────────────────────────────────────

export function ModuloRitenuta({ cantiereId, salId, iniziali }: { cantiereId: string; salId: string; iniziali: Readonly<Record<string, string>> }) {
  const [stato, invia, inAttesa] = useActionState(ritenutaSalAzione, STATO_VUOTO);
  const v = stato.valori ?? iniziali;
  const e = stato.errori ?? {};
  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="cantiereId" value={cantiereId} />
      <input type="hidden" name="salId" value={salId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_RITENUTA} />
      <GrigliaCampi>
        <CampoImporto
          id={idCampo("ritenuta")}
          etichetta="Ritenuta di garanzia"
          nome="ritenuta"
          larghezza="meta"
          defaultValue={v.ritenuta}
          errore={e.ritenuta}
          aiuto="Anche 0. Il pagamento all'impresa è l'importo meno la ritenuta."
        />
        <AreaTesto
          id={idCampo("note")}
          etichetta="Note"
          nome="note"
          righe={3}
          defaultValue={v.note}
          errore={e.note}
          maxLength={2000}
          aiuto="Le leggono l'impresa, il direttore dei lavori e il cliente: niente note interne."
          facoltativo
        />
      </GrigliaCampi>
      <BarraAzioni>
        <Pulsante type="submit" variante="secondario" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva ritenuta e note"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
