"use client";
// I moduli di un salvadanaio: quello nuovo (di una persona, di un'operazione o generale) e la
// modifica (nome, budget, aperto o chiuso, note). Client solo per useActionState e per mostrare
// i campi del tipo scelto; le regole (uno per persona, uno per operazione) le controlla il server.
import { useActionState, useState, type ChangeEvent } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, Avviso, BarraAzioni, Campo, CampoImporto, Casella, GrigliaCampi, Gruppo, Pila, Pulsante, Scelta, Selezione } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { creaSalvadanaioAzione, salvaSalvadanaioAzione } from "../azioni";
import { NOMI_CAMPI_SALVADANAIO } from "../tipi";
import { DESCRIZIONI_TIPI_SALVADANAIO, NOMI_TIPI_SALVADANAIO, TIPI_SALVADANAIO } from "../valori";
import stili from "../cassa.module.css";

const OPZIONI_TIPI = TIPI_SALVADANAIO.map((t) => ({ valore: t, etichetta: NOMI_TIPI_SALVADANAIO[t], descrizione: DESCRIZIONI_TIPI_SALVADANAIO[t] }));

const AIUTO_BUDGET = "Quanto si prevede di spendere, dal Calcolo ROI: serve per il budget residuo e il margine. Vuoto = non ancora deciso.";

export interface ModuloNuovoSalvadanaioProps {
  /** Le persone che non hanno ancora un salvadanaio. */
  persone: readonly { id: string; nome: string }[];
  /** Le operazioni vive che non hanno ancora un salvadanaio. */
  operazioni: readonly { id: string; codice: string; nome: string }[];
  iniziali: { tipo: string; persona: string; operazione: string };
}

export function ModuloNuovoSalvadanaio({ persone, operazioni, iniziali }: ModuloNuovoSalvadanaioProps) {
  const [stato, invia, inAttesa] = useActionState(creaSalvadanaioAzione, STATO_VUOTO);
  const valori = { nome: "", budget: "", note: "", ...iniziali, ...stato.valori };
  const errori = stato.errori ?? {};
  const [tipo, setTipo] = useState(iniziali.tipo);

  const scegliTipo = (evento: ChangeEvent<HTMLDivElement>) => {
    const bersaglio = evento.target;
    if (bersaglio instanceof HTMLInputElement && bersaglio.name === "tipo") setTipo(bersaglio.value);
  };

  return (
    <form action={invia} noValidate className={stili.modulo}>
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_SALVADANAIO} />
      <Pila spazio="sezioni" key={JSON.stringify(stato.valori ?? null)}>
        <Gruppo legenda="Di chi è">
          <div id={idCampo("tipo")} onChange={scegliTipo}>
            <Scelta legenda="Tipo" nome="tipo" opzioni={OPZIONI_TIPI} valore={tipo} errore={errori.tipo} obbligatorio />
          </div>
          {tipo === "persona" ? (
            persone.length > 0 ? (
              <Selezione
                id={idCampo("persona")}
                etichetta="Persona"
                nome="persona"
                aiuto="Soci e investitori che non hanno ancora un salvadanaio."
                opzioni={persone.map((p) => ({ valore: p.id, etichetta: p.nome }))}
                vuota="Scegli la persona"
                defaultValue={valori.persona}
                errore={errori.persona}
                required
              />
            ) : (
              <Avviso tipo="info" titolo="Nessuna persona da aggiungere">
                Soci e investitori hanno già il loro salvadanaio. Per una persona nuova, aggiungi in rubrica la categoria socio o investitore.
              </Avviso>
            )
          ) : null}
          {tipo === "operazione" ? (
            operazioni.length > 0 ? (
              <GrigliaCampi>
                <Selezione
                  id={idCampo("operazione")}
                  etichetta="Operazione"
                  nome="operazione"
                  aiuto="Le operazioni aperte che non hanno ancora un salvadanaio."
                  opzioni={operazioni.map((o) => ({ valore: o.id, etichetta: `${o.codice} · ${o.nome}` }))}
                  vuota="Scegli l'operazione"
                  defaultValue={valori.operazione}
                  errore={errori.operazione}
                  required
                />
                <CampoImporto
                  id={idCampo("budget")}
                  etichetta="Budget"
                  nome="budget"
                  larghezza="terzo"
                  defaultValue={valori.budget}
                  errore={errori.budget}
                  aiuto={AIUTO_BUDGET}
                  facoltativo
                />
              </GrigliaCampi>
            ) : (
              <Avviso tipo="info" titolo="Nessuna operazione da aggiungere">
                Tutte le operazioni aperte hanno già il loro salvadanaio.
              </Avviso>
            )
          ) : null}
        </Gruppo>

        <Gruppo legenda="Nome e note">
          <GrigliaCampi>
            <Campo
              id={idCampo("nome")}
              etichetta="Nome"
              nome="nome"
              defaultValue={valori.nome}
              errore={errori.nome}
              maxLength={120}
              aiuto={
                tipo === "generale"
                  ? "Per esempio «Spese della banca»."
                  : "Vuoto = il nome della persona o il codice dell'operazione, come nel resto del gestionale."
              }
              facoltativo={tipo !== "generale"}
              required={tipo === "generale"}
            />
            <AreaTesto id={idCampo("note")} etichetta="Note" nome="note" defaultValue={valori.note} errore={errori.note} maxLength={2000} righe={3} facoltativo />
          </GrigliaCampi>
        </Gruppo>
      </Pila>

      <BarraAzioni>
        <Pulsante href="/cassa/salvadanai" variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Crea il salvadanaio"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}

export interface ModuloModificaSalvadanaioProps {
  id: string;
  tipo: string;
  nome: string;
  /** Il budget già scritto, come testo del campo («290.000,00»), o vuoto. */
  budget: string;
  attivo: boolean;
  note: string;
}

export function ModuloModificaSalvadanaio({ id, tipo, nome, budget, attivo, note }: ModuloModificaSalvadanaioProps) {
  const [stato, invia, inAttesa] = useActionState(salvaSalvadanaioAzione, STATO_VUOTO);
  const inviati = stato.valori;
  const errori = stato.errori ?? {};
  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="id" value={id} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_SALVADANAIO} />
      <Pila spazio="sezioni" key={JSON.stringify(inviati ?? null)}>
        <GrigliaCampi>
          <Campo
            id={idCampo("nome")}
            etichetta="Nome"
            nome="nome"
            defaultValue={inviati?.nome ?? nome}
            errore={errori.nome}
            maxLength={120}
            aiuto="Il nome nelle tendine e negli elenchi della cassa."
            required
          />
          {tipo === "operazione" ? (
            <CampoImporto
              id={idCampo("budget")}
              etichetta="Budget"
              nome="budget"
              larghezza="terzo"
              defaultValue={inviati?.budget ?? budget}
              errore={errori.budget}
              aiuto={AIUTO_BUDGET}
              facoltativo
            />
          ) : null}
          <Casella
            id={idCampo("attivo")}
            etichetta="Aperto"
            nome="attivo"
            defaultChecked={inviati ? inviati.attivo === "1" : attivo}
            aiuto="Chiuso: resta nello storico con i suoi movimenti, ma non se ne possono registrare di nuovi."
          />
          <AreaTesto
            id={idCampo("note")}
            etichetta="Note"
            nome="note"
            defaultValue={inviati?.note ?? note}
            errore={errori.note}
            maxLength={2000}
            righe={3}
            facoltativo
          />
        </GrigliaCampi>
      </Pila>
      <BarraAzioni>
        <Pulsante href={`/cassa/salvadanai/${id}`} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva il salvadanaio"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
