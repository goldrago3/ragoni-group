"use client";
// Una voce del computo metrico: categoria, lavorazione, unità, quantità e prezzo unitario di
// riferimento (IVA esclusa). Si può partire da un prezzo del prezziario: lavorazione, categoria,
// unità, prezzo e codice del Prezzario regionale si riempiono da soli e si possono correggere.
// L'importo (quantità per prezzo) si vede mentre si scrive; lo ricalcola comunque il database.
import { useActionState, useState } from "react";
import { formatoEuro, formatoNumero, leggiNumero } from "@/lib/formato";
import { STATO_VUOTO } from "@/lib/moduli";
import { BarraAzioni, Campo, CampoImporto, CampoNumero, GrigliaCampi, Pulsante, Selezione, type GruppoOpzioni, type Opzione } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { salvaVoceComputoAzione } from "../azioni";
import { NOMI_CAMPI_VOCE_COMPUTO, type PrezzoProposto } from "../tipi";
import stili from "../cantieri.module.css";

export interface ModuloVoceComputoProps {
  cantiereId: string;
  /** La voce da modificare; senza, il modulo ne aggiunge una. */
  voceId?: string;
  iniziali: Readonly<Record<string, string>>;
  /** Gli ultimi prezzi del prezziario, per partire da lì. */
  prezzi: readonly PrezzoProposto[];
  /** Le categorie già usate, come suggerimenti. */
  categorie: readonly string[];
  annulla: string;
}

function inCifre(valore: number): string {
  return formatoNumero(valore, { decimali: 2, minimiDecimali: 0 });
}

export function ModuloVoceComputo({ cantiereId, voceId, iniziali, prezzi, categorie, annulla }: ModuloVoceComputoProps) {
  const [stato, invia, inAttesa] = useActionState(salvaVoceComputoAzione, STATO_VUOTO);
  const v = stato.valori ?? iniziali;
  const e = stato.errori ?? {};
  // Campi controllati: un prezzo scelto dal prezziario li riempie.
  const [campi, setCampi] = useState({
    prezziarioId: v.prezziarioId ?? "",
    codice: v.codice ?? "",
    categoria: v.categoria ?? "",
    descrizione: v.descrizione ?? "",
    unitaMisura: v.unitaMisura ?? "",
    quantita: v.quantita ?? "",
    prezzoRiferimento: v.prezzoRiferimento ?? "",
  });
  const cambia = (nome: keyof typeof campi) => (evento: { target: { value: string } }) => setCampi((prima) => ({ ...prima, [nome]: evento.target.value }));

  function scegliPrezzo(id: string) {
    const prezzo = prezzi.find((p) => p.id === id);
    setCampi((prima) =>
      prezzo
        ? {
            ...prima,
            prezziarioId: id,
            codice: prezzo.codiceRegionale ?? prima.codice,
            categoria: prezzo.categoria,
            descrizione: prezzo.lavorazione,
            unitaMisura: prezzo.unitaMisura,
            prezzoRiferimento: inCifre(prezzo.prezzo),
          }
        : { ...prima, prezziarioId: "" },
    );
  }

  const quantita = leggiNumero(campi.quantita);
  const prezzo = leggiNumero(campi.prezzoRiferimento);
  const importo = quantita !== null && prezzo !== null ? Math.round(quantita * prezzo * 100) / 100 : null;

  // Le opzioni del prezziario, per categoria.
  const perCategoria = new Map<string, Opzione[]>();
  for (const p of prezzi) {
    const opzioni = perCategoria.get(p.categoria) ?? [];
    opzioni.push({ valore: p.id, etichetta: p.etichetta });
    perCategoria.set(p.categoria, opzioni);
  }
  const gruppi: GruppoOpzioni[] = [...perCategoria].map(([gruppo, opzioni]) => ({ gruppo, opzioni }));

  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="cantiereId" value={cantiereId} />
      {voceId ? <input type="hidden" name="voceId" value={voceId} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_VOCE_COMPUTO} />

      <GrigliaCampi>
        {prezzi.length > 0 ? (
          <Selezione
            id={idCampo("prezziarioId")}
            etichetta="Parti da un prezzo del prezziario"
            nome="prezziarioId"
            vuota="Nessuno: scrivo la voce"
            opzioni={gruppi}
            value={campi.prezziarioId}
            onChange={(evento) => scegliPrezzo(evento.target.value)}
            errore={e.prezziarioId}
            aiuto="Riempie lavorazione, categoria, unità e prezzo: si possono correggere."
            facoltativo
          />
        ) : null}
        <Campo
          id={idCampo("categoria")}
          etichetta="Categoria"
          nome="categoria"
          larghezza="meta"
          value={campi.categoria}
          onChange={cambia("categoria")}
          errore={e.categoria}
          maxLength={80}
          list="categorie-computo"
          placeholder="Es. Demolizioni"
          autoComplete="off"
          required
        />
        <Campo
          id={idCampo("codice")}
          etichetta="Codice del Prezzario regionale"
          nome="codice"
          larghezza="meta"
          value={campi.codice}
          onChange={cambia("codice")}
          errore={e.codice}
          maxLength={40}
          autoComplete="off"
          facoltativo
        />
        <Campo
          id={idCampo("descrizione")}
          etichetta="Lavorazione"
          nome="descrizione"
          value={campi.descrizione}
          onChange={cambia("descrizione")}
          errore={e.descrizione}
          maxLength={1000}
          placeholder="Es. Demolizione tramezzi in laterizio"
          required
        />
        <Campo
          id={idCampo("unitaMisura")}
          etichetta="Unità di misura"
          nome="unitaMisura"
          larghezza="terzo"
          value={campi.unitaMisura}
          onChange={cambia("unitaMisura")}
          errore={e.unitaMisura}
          maxLength={12}
          list="unita-computo"
          placeholder="mq, ml, cad, a corpo"
          autoComplete="off"
          required
        />
        <CampoNumero
          id={idCampo("quantita")}
          etichetta="Quantità"
          nome="quantita"
          larghezza="terzo"
          value={campi.quantita}
          onChange={cambia("quantita")}
          errore={e.quantita}
          placeholder="Es. 40"
          required
        />
        <CampoImporto
          id={idCampo("prezzoRiferimento")}
          etichetta="Prezzo unitario di riferimento"
          nome="prezzoRiferimento"
          larghezza="terzo"
          value={campi.prezzoRiferimento}
          onChange={cambia("prezzoRiferimento")}
          errore={e.prezzoRiferimento}
          aiuto="IVA esclusa. È la stima di Ragoni: le imprese non la vedono."
          facoltativo
        />
      </GrigliaCampi>
      <p className={stili.totaleRighe} aria-live="polite">
        <span>Importo della voce</span>
        <span className="cifre">{importo === null ? "—" : formatoEuro(importo)}</span>
      </p>
      <datalist id="categorie-computo">
        {categorie.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <datalist id="unita-computo">
        {["mq", "ml", "mc", "cad", "kg", "ore", "a corpo"].map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>

      <BarraAzioni nota="I campi senza «(facoltativo)» sono obbligatori.">
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : voceId ? "Salva la voce" : "Aggiungi al computo"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
