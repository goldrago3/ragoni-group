"use client";
// Il modulo dell'importazione: che cosa importi (il preset), il file o le righe incollate, poi
// «Prova senza scrivere» e solo dopo «Importa». Si manda con onSubmit e non con action, così il
// file scelto resta tra un passo e l'altro (come per gli estratti conto). Cambiato il file, le
// righe o il preset, l'esito mostrato non vale più: si nasconde e «Importa» si spegne finché non
// si rifà la prova.
import { startTransition, useActionState, useState, type FormEvent } from "react";
import { Avviso, BarraAzioni, CaricaFile, Dato, ElencoDati, Numero, Pila, Pulsante, Selezione, AreaTesto, Tabella, Gruppo, type Colonna } from "@/ui";
import { RiepilogoErrori } from "../_parti/RiepilogoErrori";
import { idCampo } from "../_parti/valori";
import { PRESET, PRESET_IMPORT, NOMI_CAMPI, type Campo, type Preset } from "./_lib/preset";
import { importaFoglioAzione } from "./azioni";
import { DIMENSIONE_MASSIMA, NOMI_CAMPI_IMPORTA, STATO_IMPORTA_FOGLIO } from "./tipi";
import type { EsitoRiga } from "@/server/moduli/importa";
import stili from "./importa.module.css";

const NOMI_ESITI: Record<EsitoRiga["esito"], { prova: string; fatto: string }> = {
  creato: { prova: "Si crea", fatto: "Creato" },
  doppione: { prova: "C'è già", fatto: "C'era già" },
  scartato: { prova: "Scartata", fatto: "Scartata" },
};

function colonne(prova: boolean, preset: Preset): Colonna<EsitoRiga>[] {
  return [
    { chiave: "riga", titolo: "Riga", tipo: "numero", larghezza: "stretta", cella: (r) => r.numero },
    { chiave: "immobile", titolo: preset === "rubrica" ? "Contatto" : preset === "movimenti" ? "Movimento" : preset === "prezziario" ? "Lavorazione" : "Immobile", principale: true, larghezza: "larga", cella: (r) => r.etichetta },
    { chiave: "esito", titolo: "Esito", telefono: "testa", larghezza: "stretta", cella: (r) => (prova ? NOMI_ESITI[r.esito].prova : NOMI_ESITI[r.esito].fatto) },
    {
      chiave: "dettaglio",
      titolo: "Dettaglio",
      larghezza: "larga",
      cella: (r) =>
        r.esito === "scartato" ? (
          r.errore
        ) : r.esito === "doppione" && "messaggio" in r ? (
          r.messaggio
        ) : r.esito === "doppione" ? (
          <a href={`/immobili/${r.beneId}`}>
            {r.codice} · {r.nome} (stesso {r.per === "link" ? "link" : "indirizzo"})
          </a>
        ) : (
          <>
            {prova ? "Diventerà " : ""}
            {r.codice} · {r.nome}
            {r.avvisi.length > 0 ? (
              <ul className={stili.avvisi}>
                {r.avvisi.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            ) : null}
          </>
        ),
    },
  ];
}

function cosa(preset: Preset): string {
  return preset === "prezziario" ? "prezzi" : preset === "movimenti" ? "movimenti" : preset === "rubrica" ? "contatti" : preset === "lotti" || preset === "censimento" || preset === "esiti" ? "lotti" : "immobili";
}

export function ModuloImportaFoglio({ presetIniziale }: { presetIniziale: Preset }) {
  const [stato, azione, inAttesa] = useActionState(importaFoglioAzione, STATO_IMPORTA_FOGLIO);
  const [cambiato, setCambiato] = useState(false);
  const [fileGrande, setFileGrande] = useState(false);
  const esito = cambiato ? undefined : stato.esito;
  const provaRiuscita = esito?.prova === true && esito.conteggi.creati > 0;

  function invia(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dati = new FormData(evento.currentTarget);
    const file = dati.get("file");
    const troppo = file instanceof File && file.size > DIMENSIONE_MASSIMA;
    setFileGrande(troppo);
    if (troppo) return;
    const pulsante = (evento.nativeEvent as SubmitEvent).submitter;
    if (pulsante instanceof HTMLButtonElement && pulsante.name) dati.set(pulsante.name, pulsante.value);
    setCambiato(false);
    startTransition(() => azione(dati));
  }

  const mappatura = esito ? (Object.entries(esito.letto.intestazione.mappatura) as [Campo, number][]) : [];
  return (
    <form onSubmit={invia} onChange={() => setCambiato(true)} noValidate className={stili.modulo}>
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_IMPORTA} />
      <Pila spazio="sezioni">
        <Gruppo legenda="Che cosa importi">
          <Selezione
            id={idCampo("preset")}
            etichetta="Foglio"
            nome="preset"
            opzioni={PRESET.map((p) => ({ valore: p, etichetta: PRESET_IMPORT[p].nome }))}
            defaultValue={stato.valori?.preset ?? presetIniziale}
            errore={stato.errori?.preset}
            aiuto="Pipeline: gli immobili vivi. Archivio: gli scartati, già archiviati con il motivo. Lotti vivi e Censimento: le aste."
          />
        </Gruppo>
        <Gruppo legenda="I dati" descrizione="Un file Excel (.xlsx) o CSV, oppure le righe copiate dal foglio Google, intestazioni comprese.">
          <div id={idCampo("file")}>
            <CaricaFile
              nome="file"
              etichetta="File Excel o CSV"
              accetta=".xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              errore={fileGrande ? "Il file supera i 4 MB: dividilo in due." : stato.errori?.file}
              aiuto="Da Google Sheets: File → Scarica → Microsoft Excel. Si legge la scheda con il nome del foglio scelto."
              facoltativo
            />
          </div>
          <AreaTesto
            id={idCampo("testo")}
            etichetta="Oppure incolla le righe"
            nome="testo"
            righe={6}
            defaultValue={stato.valori?.testo ?? ""}
            errore={stato.errori?.testo}
            aiuto="Seleziona nel foglio dalla riga delle intestazioni in giù, copia e incolla qui."
            facoltativo
          />
        </Gruppo>
        <BarraAzioni nota="La prova fa tutto e poi annulla: niente si salva finché non premi «Importa».">
          <Pulsante type="submit" name="modo" value="prova" variante={provaRiuscita ? "secondario" : "principale"} disabled={inAttesa}>
            {inAttesa ? "Lettura…" : "Prova senza scrivere"}
          </Pulsante>
          <Pulsante type="submit" name="modo" value="importa" disabled={inAttesa || !provaRiuscita}>
            Importa
          </Pulsante>
        </BarraAzioni>
        {esito ? (
          <Pila spazio="medio">
            <Avviso tipo={esito.prova ? "info" : "successo"} titolo={esito.prova ? "Prova: niente è stato salvato" : "Importazione fatta"}>
              {esito.prova
                ? `Dal ${stato.origine ?? "file"}: ${esito.conteggi.creati} ${cosa(esito.preset)} si creerebbero, ${esito.conteggi.doppioni} ci sono già, ${esito.conteggi.scartati} righe si scartano.`
                : `Dal ${stato.origine ?? "file"}: ${esito.conteggi.creati} ${cosa(esito.preset)} creati, ${esito.conteggi.doppioni} c'erano già, ${esito.conteggi.scartati} righe scartate.`}
            </Avviso>
            <ElencoDati colonne={2} etichetta="Che cosa c'è nel file">
              <Dato termine={esito.prova ? "Da creare" : "Creati"} numero>
                <Numero valore={esito.conteggi.creati} />
              </Dato>
              <Dato termine="Già presenti, saltati" numero>
                <Numero valore={esito.conteggi.doppioni} />
              </Dato>
              <Dato termine="Scartate" numero>
                <Numero valore={esito.conteggi.scartati} />
              </Dato>
              <Dato termine="Con avvisi" numero>
                <Numero valore={esito.conteggi.conAvvisi} />
              </Dato>
            </ElencoDati>
            <details className={stili.dettagli}>
              <summary>Come ho letto le colonne (riga {esito.letto.intestazione.indice + 1} del foglio)</summary>
              <ul className={stili.mappatura}>
                {mappatura.map(([campo, colonna]) => (
                  <li key={campo}>
                    Colonna {colonna + 1} → {NOMI_CAMPI[campo]}
                  </li>
                ))}
                {esito.letto.intestazione.ignorate.length > 0 ? <li>Ignorate: {esito.letto.intestazione.ignorate.join(", ")}</li> : null}
                {esito.letto.oltre > 0 ? <li>Oltre il limite di 1.000 righe, non lette: {esito.letto.oltre}</li> : null}
              </ul>
            </details>
            <Tabella didascalia="Esito riga per riga" colonne={colonne(esito.prova, esito.preset)} righe={esito.righe} chiave={(r) => String(r.numero)} larga />
          </Pila>
        ) : null}
      </Pila>
    </form>
  );
}
