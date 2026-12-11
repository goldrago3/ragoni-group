"use client";
// Il modulo di un'offerta nuova: il cliente, la data e la validità, il budget dei lavori (base
// della fee di project management), il prezzo di vendita (per il programma investitori), le voci
// del listino e le note per il cliente. Client per useActionState e per mostrare il prezzo di
// vendita solo quando serve. I conti li fa il server, con il listino in vigore alla data.
import { useActionState, useState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import {
  AreaTesto,
  BarraAzioni,
  CampoData,
  CampoImporto,
  Casella,
  GrigliaCampi,
  Gruppo,
  Pila,
  Pulsante,
  Selezione,
  type GruppoOpzioni,
  type Opzione,
} from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import type { VoceDaOffrire } from "../_lib/conti";
import { creaOffertaAzione } from "../azioni";
import { NOMI_CAMPI_OFFERTA } from "../tipi";
import { AIUTO_NOTE_CLIENTE } from "../valori";
import stili from "../renovation.module.css";

export interface ModuloNuovaOffertaProps {
  clienti: readonly (Opzione | GruppoOpzioni)[];
  voci: readonly VoceDaOffrire[];
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
}

export function ModuloNuovaOfferta({ clienti, voci, iniziali, annulla }: ModuloNuovaOffertaProps) {
  const [stato, invia, inAttesa] = useActionState(creaOffertaAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};
  const scelte = new Set((valori.voci ?? "").split("\n").filter(Boolean));
  const [programma, setProgramma] = useState(scelte.has("programma_investitori"));

  return (
    <form action={invia} noValidate className={stili.modulo}>
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_OFFERTA} />
      <Pila spazio="sezioni">
        <Gruppo legenda="Per chi e quando" descrizione="Il numero si assegna da solo: anno e progressivo, per esempio 2026-004.">
          <GrigliaCampi>
            <Selezione
              id={idCampo("clienteId")}
              etichetta="Cliente"
              nome="clienteId"
              vuota="Scegli il cliente"
              opzioni={clienti}
              defaultValue={valori.clienteId ?? ""}
              errore={errori.clienteId}
              required
            />
            <CampoData id={idCampo("data")} etichetta="Data" nome="data" defaultValue={valori.data} errore={errori.data} required />
            <CampoData
              id={idCampo("validaFino")}
              etichetta="Valida fino al"
              nome="validaFino"
              defaultValue={valori.validaFino}
              errore={errori.validaFino}
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo
          legenda="Voci del listino"
          descrizione="Prezzi del listino in vigore alla data dell'offerta, IVA esclusa. Advisory e pacchetto si scalano dalla fee di project management. Altre voci, anche scritte a mano, si aggiungono dalla scheda."
        >
          <ul className={stili.voci} id={idCampo("voci")}>
            {voci.map((v) => (
              <li key={v.voce}>
                <Casella
                  etichetta={v.nome}
                  nome="voci"
                  valore={v.voce}
                  aiuto={v.disponibile ? v.prezzo : `${v.prezzo} nel listino in vigore: per ora non si può offrire.`}
                  defaultChecked={scelte.has(v.voce)}
                  disabled={!v.disponibile}
                  onChange={v.voce === "programma_investitori" ? (evento) => setProgramma(evento.currentTarget.checked) : undefined}
                />
              </li>
            ))}
          </ul>
          {errori.voci ? <p className={stili.piccolo}>{errori.voci}</p> : null}
        </Gruppo>

        <Gruppo legenda="Base del calcolo">
          <GrigliaCampi>
            <CampoImporto
              id={idCampo("budgetLavori")}
              etichetta="Budget lavori"
              nome="budgetLavori"
              larghezza="meta"
              defaultValue={valori.budgetLavori}
              errore={errori.budgetLavori}
              placeholder="150.000"
              aiuto="Serve per il project management: la fee si calcola a scaglioni su questo importo."
              facoltativo
            />
            {programma ? (
              <CampoImporto
                id={idCampo("prezzoVendita")}
                etichetta="Prezzo di vendita previsto"
                nome="prezzoVendita"
                larghezza="meta"
                defaultValue={valori.prezzoVendita}
                errore={errori.prezzoVendita}
                placeholder="300.000"
                aiuto="Per il programma investitori: la fee è una percentuale del prezzo di vendita."
                required
              />
            ) : null}
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Note per il cliente">
          <GrigliaCampi>
            <AreaTesto
              id={idCampo("note")}
              etichetta="Note"
              nome="note"
              righe={4}
              defaultValue={valori.note}
              errore={errori.note}
              aiuto={AIUTO_NOTE_CLIENTE}
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>
      </Pila>

      <BarraAzioni nota="L'offerta nasce in bozza: si controlla, si stampa e poi si segna come inviata.">
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Preparazione…" : "Prepara l'offerta"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
