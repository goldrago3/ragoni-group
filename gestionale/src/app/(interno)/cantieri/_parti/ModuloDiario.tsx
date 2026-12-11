"use client";
// Una voce del diario di cantiere, con le foto scattate col telefono. Tre passi, tutti dal
// browser: 1) si salva la voce (giorno, che cosa è successo, meteo, chi c'era); 2) ogni foto
// si riduce nel browser (lato lungo 2400 px, JPEG: si carica in fretta anche col 4G e perde i
// dati di posizione dello scatto) e si carica legata alla voce: fino a 3,5 MB passa dal server,
// oltre va all'archivio con un link firmato; 3) si torna al diario con il messaggio.
// Se una foto non entra la voce resta salvata e il messaggio lo dice.
import { useState, useTransition, type FormEvent } from "react";
import { STATO_VUOTO, type StatoAzione } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, Campo, CampoData, CaricaFile, Casella, GrigliaCampi, Pulsante } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { caricaFotoDiarioAzione, chiudiDiarioAzione, confermaFotoDiarioAzione, preparaFotoDiarioAzione, salvaVoceDiarioAzione } from "../azioni";
import { NOMI_CAMPI_DIARIO } from "../tipi";
import stili from "../cantieri.module.css";

/** Fino a qui la foto passa dal server (il limite delle azioni è 4 MB, con il resto del modulo). */
const DIRETTA = 3.5 * 1024 * 1024;
/** Il lato lungo delle foto ridotte: basta per i dettagli di un cantiere. */
const LATO = 2400;
const MASSIMO_FOTO = 30;

/** La foto ridotta e ricodificata in JPEG (senza i dati dello scatto); l'originale se il browser non la legge. */
async function riduci(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const immagine = await createImageBitmap(file);
    const scala = Math.min(1, LATO / Math.max(immagine.width, immagine.height));
    const tela = document.createElement("canvas");
    tela.width = Math.max(1, Math.round(immagine.width * scala));
    tela.height = Math.max(1, Math.round(immagine.height * scala));
    const contesto = tela.getContext("2d");
    if (!contesto) return file;
    contesto.drawImage(immagine, 0, 0, tela.width, tela.height);
    immagine.close();
    const ridotta = await new Promise<Blob | null>((risolvi) => tela.toBlob(risolvi, "image/jpeg", 0.85));
    if (!ridotta) return file;
    const nome = `${file.name.replace(/\.[^.]*$/, "") || "foto"}.jpg`;
    return new File([ridotta], nome, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}

/** Carica una foto sulla voce; restituisce il problema, o null se è andata. */
async function caricaFoto(originale: File, cantiereId: string, diarioId: string): Promise<string | null> {
  const foto = await riduci(originale);
  const dati = new FormData();
  dati.set("cantiereId", cantiereId);
  dati.set("diarioId", diarioId);
  if (foto.size <= DIRETTA) {
    dati.set("file", foto);
    const esito = await caricaFotoDiarioAzione(dati);
    return esito.ok ? null : (esito.messaggio ?? "Foto non caricata.");
  }
  dati.set("nomeFile", foto.name);
  dati.set("dimensione", String(foto.size));
  dati.set("mime", foto.type || "application/octet-stream");
  const prenotazione = await preparaFotoDiarioAzione(dati);
  if (!prenotazione.ok) return prenotazione.stato.messaggio ?? "Foto non caricata.";
  const risposta = await fetch(prenotazione.indirizzo, { method: "PUT", body: foto, headers: { "content-type": foto.type || "application/octet-stream" } });
  if (!risposta.ok) return "La foto non è arrivata all'archivio.";
  const conferma = await confermaFotoDiarioAzione(prenotazione.ricevuta);
  return conferma.ok ? null : (conferma.messaggio ?? "Foto non caricata.");
}

export interface ModuloDiarioProps {
  cantiereId: string;
  /** La voce da correggere; senza, il modulo ne aggiunge una. */
  diarioId?: string;
  /** Solo un interno decide che cosa vede il cliente. */
  interno: boolean;
  /**
   * Il cantiere è di un'operazione con investitori: un interno decide anche se loro leggono la
   * voce nella loro area. Senza operazione la casella non c'è (non avrebbe nessuno a cui mostrarla).
   */
  perInvestitori?: boolean;
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
}

export function ModuloDiario({ cantiereId, diarioId, interno, perInvestitori = false, iniziali, annulla }: ModuloDiarioProps) {
  const [stato, setStato] = useState<StatoAzione>(STATO_VUOTO);
  const [passo, setPasso] = useState<string | null>(null);
  const [inAttesa, avvia] = useTransition();
  const v = stato.valori ?? iniziali;
  const e = stato.errori ?? {};

  function invia(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dati = new FormData(evento.currentTarget);
    const foto = [...dati.getAll("scatti"), ...dati.getAll("galleria")].filter((f): f is File => f instanceof File && f.size > 0);
    dati.delete("scatti");
    dati.delete("galleria");
    if (foto.length > MASSIMO_FOTO) {
      setStato({ messaggio: `Al massimo ${MASSIMO_FOTO} foto per voce.`, errori: { foto: `Scegli al massimo ${MASSIMO_FOTO} foto.` } });
      return;
    }
    avvia(async () => {
      setPasso("Salvataggio della voce…");
      const esito = await salvaVoceDiarioAzione(STATO_VUOTO, dati);
      if (!esito.ok || !esito.diarioId) {
        setPasso(null);
        setStato(esito);
        return;
      }
      let caricate = 0;
      let scartate = 0;
      for (const [indice, file] of foto.entries()) {
        setPasso(`Foto ${indice + 1} di ${foto.length}…`);
        try {
          const problema = await caricaFoto(file, cantiereId, esito.diarioId);
          if (problema) scartate += 1;
          else caricate += 1;
        } catch {
          scartate += 1;
        }
      }
      setPasso("Fatto: torno al diario…");
      const fine = new FormData();
      fine.set("cantiereId", cantiereId);
      fine.set("diarioId", esito.diarioId);
      if (!diarioId) fine.set("nuova", "1");
      fine.set("caricate", String(caricate));
      fine.set("scartate", String(scartate));
      await chiudiDiarioAzione(fine);
    });
  }

  return (
    <form onSubmit={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="cantiereId" value={cantiereId} />
      {diarioId ? <input type="hidden" name="diarioId" value={diarioId} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_DIARIO} />
      <GrigliaCampi>
        <CampoData id={idCampo("data")} etichetta="Giorno" nome="data" defaultValue={v.data} errore={e.data} required />
        <Campo
          id={idCampo("meteo")}
          etichetta="Meteo"
          nome="meteo"
          larghezza="terzo"
          defaultValue={v.meteo}
          errore={e.meteo}
          maxLength={60}
          list="meteo-diario"
          placeholder="Es. sereno"
          autoComplete="off"
          facoltativo
        />
        <AreaTesto
          id={idCampo("testo")}
          etichetta="Che cosa è successo"
          nome="testo"
          righe={6}
          defaultValue={v.testo}
          errore={e.testo}
          maxLength={8000}
          aiuto="Lavori fatti, consegne, problemi, decisioni prese in cantiere."
          required
        />
        <Campo
          id={idCampo("presenze")}
          etichetta="Chi c'era"
          nome="presenze"
          defaultValue={v.presenze}
          errore={e.presenze}
          maxLength={500}
          placeholder="Es. impresa con 3 operai, elettricista, direttore dei lavori"
          facoltativo
        />
        {interno ? (
          <Casella
            id={idCampo("visibileCliente")}
            etichetta="Visibile al cliente"
            nome="visibileCliente"
            defaultChecked={v.visibileCliente === "1"}
            aiuto="Il cliente vede la voce e le sue foto nella sua area."
          />
        ) : null}
        {interno && perInvestitori ? (
          <Casella
            id={idCampo("visibileInvestitori")}
            etichetta="Visibile agli investitori"
            nome="visibileInvestitori"
            defaultChecked={v.visibileInvestitori === "1"}
            aiuto="Gli investitori dell'operazione leggono giorno e testo nella loro area, in «Dal cantiere». Foto e presenze restano qui."
          />
        ) : null}
      </GrigliaCampi>
      <div id={idCampo("foto")} className={stili.foto}>
        <CaricaFile nome="scatti" etichetta="Scatta una foto" accetta="image/*" fotocamera multiplo facoltativo errore={e.foto} />
        <CaricaFile nome="galleria" etichetta="Scegli dalla galleria" accetta="image/*" multiplo facoltativo aiuto={`Fino a ${MASSIMO_FOTO} foto. Si riducono prima di partire.`} />
      </div>
      <datalist id="meteo-diario">
        {["Sereno", "Nuvoloso", "Pioggia", "Vento forte", "Neve", "Caldo intenso"].map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      {passo ? (
        <p className={stili.avanzamentoFoto} role="status">
          {passo}
        </p>
      ) : null}
      <BarraAzioni nota={interno ? undefined : "Cliente e investitori non vedono le voci della squadra finché Ragoni non le rende visibili."}>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : diarioId ? "Salva la voce" : "Aggiungi al diario"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
