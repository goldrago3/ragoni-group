"use client";
// I moduli di varianti, pagamenti e cronoprogramma. Client solo per useActionState: errori
// campo per campo e valori rimessi dopo un invio sbagliato.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, Campo, CampoData, CampoImporto, CampoNumero, Casella, GrigliaCampi, Pulsante, Scelta, Selezione, type Opzione } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { NOMI_STATI_ATTIVITA, STATI_ATTIVITA } from "../_lib/nomi";
import { avanzamentoAzione, salvaAttivitaAzione, salvaPagamentoAzione, salvaVarianteAzione } from "../azioni";
import { NOMI_CAMPI_ATTIVITA, NOMI_CAMPI_AVANZAMENTO, NOMI_CAMPI_PAGAMENTO, NOMI_CAMPI_VARIANTE } from "../tipi";
import stili from "../cantieri.module.css";

const OPZIONI_STATI_ATTIVITA: Opzione[] = STATI_ATTIVITA.map((s) => ({ valore: s, etichetta: NOMI_STATI_ATTIVITA[s].etichetta }));
const NOTA_OBBLIGATORI = "I campi senza «(facoltativo)» sono obbligatori.";

interface Comuni {
  cantiereId: string;
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
}

// ─── Variante ───────────────────────────────────────────────────────────────────────────

export function ModuloVariante({ cantiereId, varianteId, imprese, iniziali, annulla }: Comuni & { varianteId?: string; imprese: readonly Opzione[] }) {
  const [stato, invia, inAttesa] = useActionState(salvaVarianteAzione, STATO_VUOTO);
  const v = stato.valori ?? iniziali;
  const e = stato.errori ?? {};
  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="cantiereId" value={cantiereId} />
      {varianteId ? <input type="hidden" name="varianteId" value={varianteId} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_VARIANTE} />
      <GrigliaCampi>
        <CampoNumero id={idCampo("numero")} etichetta="Numero" nome="numero" larghezza="quarto" decimali={false} defaultValue={v.numero} errore={e.numero} required />
        <CampoData id={idCampo("data")} etichetta="Data" nome="data" defaultValue={v.data} errore={e.data} required />
        <AreaTesto
          id={idCampo("descrizione")}
          etichetta="Che cosa cambia"
          nome="descrizione"
          righe={3}
          defaultValue={v.descrizione}
          errore={e.descrizione}
          maxLength={2000}
          aiuto="Per esempio «Bagno: piatto doccia al posto della vasca». La legge la squadra del cantiere e il cliente."
          required
        />
        <Selezione
          id={idCampo("impresaId")}
          etichetta="Impresa"
          nome="impresaId"
          vuota="Nessuna in particolare"
          opzioni={imprese}
          defaultValue={v.impresaId ?? ""}
          errore={e.impresaId}
          facoltativo
        />
        <CampoImporto
          id={idCampo("importo")}
          etichetta="Effetto sul costo"
          nome="importo"
          larghezza="meta"
          defaultValue={v.importo}
          errore={e.importo}
          placeholder="Es. 2.500 oppure -800"
          aiuto="IVA esclusa. Negativo se si risparmia. Conta nel margine quando la variante è approvata."
        />
        <CampoNumero
          id={idCampo("giorni")}
          etichetta="Giorni in più o in meno"
          nome="giorni"
          larghezza="meta"
          decimali={false}
          defaultValue={v.giorni}
          errore={e.giorni}
          aiuto="Effetto sui tempi: negativo se si accorcia."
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
          aiuto="Le leggono la squadra del cantiere e il cliente: niente note interne."
          facoltativo
        />
      </GrigliaCampi>
      <BarraAzioni nota={NOTA_OBBLIGATORI}>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : varianteId ? "Salva la variante" : "Proponi la variante"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}

// ─── Pagamento ──────────────────────────────────────────────────────────────────────────

const STATI_PAGAMENTO_MODULO = [
  { valore: "previsto", etichetta: "Previsto", descrizione: "Da pagare: serve la data prevista." },
  { valore: "pagato", etichetta: "Già pagato", descrizione: "Serve la data del pagamento." },
];

export function ModuloPagamento({
  cantiereId,
  pagamentoId,
  beneficiari,
  sal,
  chiPaga,
  iniziali,
  annulla,
}: Comuni & { pagamentoId?: string; beneficiari: readonly Opzione[]; sal: readonly Opzione[]; chiPaga: string }) {
  const [stato, invia, inAttesa] = useActionState(salvaPagamentoAzione, STATO_VUOTO);
  const v = stato.valori ?? iniziali;
  const e = stato.errori ?? {};
  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="cantiereId" value={cantiereId} />
      {pagamentoId ? <input type="hidden" name="pagamentoId" value={pagamentoId} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_PAGAMENTO} />
      <p className={stili.consulente}>
        Paga: <strong>{chiPaga}</strong>. Il pagamento va dal committente all&apos;impresa o al tecnico: qui si registra per seguire i residui.
      </p>
      <GrigliaCampi>
        <Selezione
          id={idCampo("beneficiarioId")}
          etichetta="Chi riceve"
          nome="beneficiarioId"
          vuota="Scegli l'impresa o il tecnico"
          opzioni={beneficiari}
          defaultValue={v.beneficiarioId ?? ""}
          errore={e.beneficiarioId}
          required
        />
        <Selezione
          id={idCampo("salId")}
          etichetta="SAL"
          nome="salId"
          vuota={sal.length > 0 ? "Nessuno (acconto, parcella…)" : "Nessun SAL approvato"}
          opzioni={sal}
          defaultValue={v.salId ?? ""}
          errore={e.salId}
          aiuto="Pagato del tutto, il SAL si segna da solo come pagato."
          facoltativo
        />
        <Campo
          id={idCampo("descrizione")}
          etichetta="Descrizione"
          nome="descrizione"
          defaultValue={v.descrizione}
          errore={e.descrizione}
          maxLength={300}
          placeholder="Es. SAL 2 oppure Acconto direzione lavori"
          required
        />
        <CampoImporto id={idCampo("importo")} etichetta="Importo" nome="importo" larghezza="meta" defaultValue={v.importo} errore={e.importo} required />
        <Scelta legenda="Stato" nome="stato" opzioni={STATI_PAGAMENTO_MODULO} valore={v.stato ?? "previsto"} errore={e.stato} inRiga obbligatorio />
        <CampoData
          id={idCampo("dataPrevista")}
          etichetta="Data prevista"
          nome="dataPrevista"
          defaultValue={v.dataPrevista}
          errore={e.dataPrevista}
          aiuto="Obbligatoria se il pagamento è previsto."
        />
        <CampoData
          id={idCampo("dataPagamento")}
          etichetta="Pagato il"
          nome="dataPagamento"
          defaultValue={v.dataPagamento}
          errore={e.dataPagamento}
          aiuto="Obbligatoria se è già pagato."
        />
        <AreaTesto
          id={idCampo("note")}
          etichetta="Note"
          nome="note"
          righe={2}
          defaultValue={v.note}
          errore={e.note}
          maxLength={1000}
          aiuto="Le leggono chi riceve il pagamento, tecnico, direttore dei lavori e cliente."
          facoltativo
        />
      </GrigliaCampi>
      <BarraAzioni nota={NOTA_OBBLIGATORI}>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva il pagamento"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}

// ─── Attività del cronoprogramma ────────────────────────────────────────────────────────

export function ModuloAttivita({
  cantiereId,
  attivitaId,
  persone,
  altre,
  iniziali,
  annulla,
}: Comuni & { attivitaId?: string; persone: readonly Opzione[]; altre: readonly Opzione[] }) {
  const [stato, invia, inAttesa] = useActionState(salvaAttivitaAzione, STATO_VUOTO);
  const v = stato.valori ?? iniziali;
  const e = stato.errori ?? {};
  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="cantiereId" value={cantiereId} />
      {attivitaId ? <input type="hidden" name="attivitaId" value={attivitaId} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_ATTIVITA} />
      <GrigliaCampi>
        <Campo
          id={idCampo("titolo")}
          etichetta="Attività"
          nome="titolo"
          larghezza="due-terzi"
          defaultValue={v.titolo}
          errore={e.titolo}
          maxLength={160}
          placeholder="Es. Impianto elettrico"
          required
        />
        <Campo id={idCampo("fase")} etichetta="Fase" nome="fase" larghezza="terzo" defaultValue={v.fase} errore={e.fase} maxLength={80} placeholder="Es. Impianti" facoltativo />
        <CampoData id={idCampo("inizio")} etichetta="Inizio" nome="inizio" defaultValue={v.inizio} errore={e.inizio} facoltativo />
        <CampoData id={idCampo("fine")} etichetta="Fine" nome="fine" defaultValue={v.fine} errore={e.fine} facoltativo />
        <CampoNumero
          id={idCampo("completamento")}
          etichetta="Avanzamento"
          nome="completamento"
          larghezza="terzo"
          suffisso="%"
          decimali={false}
          defaultValue={v.completamento}
          errore={e.completamento}
          facoltativo
        />
        <Selezione id={idCampo("stato")} etichetta="Stato" nome="stato" larghezza="terzo" opzioni={OPZIONI_STATI_ATTIVITA} defaultValue={v.stato ?? "da_fare"} errore={e.stato} />
        <Selezione
          id={idCampo("responsabileId")}
          etichetta="Chi la esegue"
          nome="responsabileId"
          vuota="Nessuno in particolare"
          opzioni={persone}
          defaultValue={v.responsabileId ?? ""}
          errore={e.responsabileId}
          facoltativo
        />
        <Selezione
          id={idCampo("dipendeDa")}
          etichetta="Dopo l'attività"
          nome="dipendeDa"
          vuota="Nessuna"
          opzioni={altre}
          defaultValue={v.dipendeDa ?? ""}
          errore={e.dipendeDa}
          aiuto="L'attività che deve finire prima."
          facoltativo
        />
        <Casella
          id={idCampo("visibileCliente")}
          etichetta="Visibile al cliente"
          nome="visibileCliente"
          defaultChecked={v.visibileCliente === "1"}
          aiuto="Il cliente vede titolo, fase, date, avanzamento e stato: non le note né chi la esegue."
        />
        <AreaTesto
          id={idCampo("note")}
          etichetta="Note di cantiere"
          nome="note"
          righe={3}
          defaultValue={v.note}
          errore={e.note}
          maxLength={2000}
          aiuto="Le leggono Ragoni e la squadra del cantiere, non il cliente."
          facoltativo
        />
      </GrigliaCampi>
      <BarraAzioni nota={NOTA_OBBLIGATORI}>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : attivitaId ? "Salva l'attività" : "Aggiungi l'attività"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}

/** Stato e avanzamento di un'attività: anche la squadra del cantiere, dal telefono. */
export function ModuloAvanzamento({ cantiereId, attivitaId, iniziali, annulla }: Comuni & { attivitaId: string }) {
  const [stato, invia, inAttesa] = useActionState(avanzamentoAzione, STATO_VUOTO);
  const v = stato.valori ?? iniziali;
  const e = stato.errori ?? {};
  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="cantiereId" value={cantiereId} />
      <input type="hidden" name="attivitaId" value={attivitaId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_AVANZAMENTO} />
      <GrigliaCampi>
        <CampoNumero
          id={idCampo("completamento")}
          etichetta="Avanzamento"
          nome="completamento"
          larghezza="meta"
          suffisso="%"
          decimali={false}
          defaultValue={v.completamento}
          errore={e.completamento}
          aiuto="Da 0 a 100. A 100 l'attività è fatta."
          required
        />
        <Selezione id={idCampo("stato")} etichetta="Stato" nome="stato" larghezza="meta" opzioni={OPZIONI_STATI_ATTIVITA} defaultValue={v.stato ?? "in_corso"} errore={e.stato} />
        <AreaTesto
          id={idCampo("note")}
          etichetta="Note di cantiere"
          nome="note"
          righe={3}
          defaultValue={v.note}
          errore={e.note}
          maxLength={2000}
          aiuto="Per esempio che cosa blocca l'attività. Le leggono Ragoni e la squadra, non il cliente."
          facoltativo
        />
      </GrigliaCampi>
      <BarraAzioni>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva l'avanzamento"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
