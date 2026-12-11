"use client";
// Il modulo per caricare un documento in una scheda. Fino a 4 MB il file viaggia con il modulo;
// oltre (fino a 50 MB) va direttamente all'archivio con un link firmato e poi si conferma.
// Nella scheda di un'operazione il modulo dice chi vedrà il documento: con la policy
// documenti_investitore (0036) senza una persona lo vedono tutti gli investitori dell'operazione,
// anche chi entra dopo; un contratto, una ricevuta o un estratto conto si lega quindi a chi
// riguarda, e l'azione lo chiede (erroreInvestitore in valori.ts).
import { useActionState, useRef, useState, type FormEvent } from "react";
import { STATO_VUOTO, type StatoAzione } from "@/lib/moduli";
import { Avviso, Campo, CampoData, CaricaFile, Casella, GrigliaCampi, Pulsante, Selezione, type Opzione } from "@/ui";
import { caricaDocumentoAzione, confermaCaricamentoAzione, preparaCaricamentoAzione } from "./azioni";
import stili from "./documenti.module.css";

const QUATTRO_MB = 4 * 1024 * 1024;
const CINQUANTA_MB = 50 * 1024 * 1024;

export interface ModuloDocumentoProps {
  /** Il legame, come campo nascosto: { beneId: "…" } o { operazioneId: "…" }… */
  legame: Record<string, string>;
  tipi: readonly Opzione[];
  tipoPredefinito?: string;
  /** La pagina da aggiornare dopo il caricamento. */
  percorso: string;
  /** Mostra le caselle per renderlo visibile al cliente o agli investitori (solo interni). */
  visibilita?: { cliente?: boolean; investitori?: boolean };
  /** Gli investitori dell'operazione, per legare il documento a uno solo di loro (solo interni). */
  investitori?: readonly Opzione[];
}

/** Il testo che accompagna la casella degli investitori: chi vedrà il documento. */
function aiutoInvestitori(conScelta: boolean): string {
  return conScelta
    ? "Senza una persona scelta qui sotto, lo vedono tutti gli investitori dell'operazione, anche chi entra dopo."
    : "Lo vedono tutti gli investitori con una posizione firmata nell'operazione, anche chi entra dopo.";
}

export function ModuloDocumento({ legame, tipi, tipoPredefinito, percorso, visibilita, investitori = [] }: ModuloDocumentoProps) {
  const [stato, invia, inAttesa] = useActionState(caricaDocumentoAzione, STATO_VUOTO);
  const [grande, setGrande] = useState<StatoAzione | null>(null);
  const [inviaGrande, setInviaGrande] = useState(false);
  const modulo = useRef<HTMLFormElement>(null);
  const attuale = grande ?? stato;
  // Dopo l'azione React riporta il modulo ai valori predefiniti (requestFormReset): dopo un errore
  // il predefinito è ciò che era scritto, caselle comprese. Un contratto respinto perché manca la
  // persona e ricaricato con la persona ma senza la casella non lo vedrebbe nessuno, in silenzio.
  const scritto = attuale.ok ? undefined : attuale.valori;

  async function caricaGrande(file: File, dati: FormData) {
    setInviaGrande(true);
    try {
      dati.delete("file");
      dati.set("nomeFile", file.name);
      dati.set("dimensione", String(file.size));
      dati.set("mime", file.type || "application/octet-stream");
      const prenotazione = await preparaCaricamentoAzione(dati);
      if (!prenotazione.ok) return setGrande(prenotazione.stato);
      const risposta = await fetch(prenotazione.indirizzo, {
        method: "PUT",
        body: file,
        headers: { "content-type": file.type || "application/octet-stream" },
      });
      if (!risposta.ok) return setGrande({ messaggio: "Il file non è arrivato all'archivio. Riprova." });
      const esito = await confermaCaricamentoAzione(prenotazione.ricevuta, percorso);
      setGrande(esito);
      if (esito.ok) modulo.current?.reset();
    } catch {
      setGrande({ messaggio: "Caricamento interrotto. Controlla la connessione e riprova." });
    } finally {
      setInviaGrande(false);
    }
  }

  function prima(evento: FormEvent<HTMLFormElement>) {
    const dati = new FormData(evento.currentTarget);
    const file = dati.get("file");
    setGrande(null);
    if (!(file instanceof File) || file.size <= QUATTRO_MB) return; // strada normale: l'azione del modulo
    evento.preventDefault();
    if (file.size > CINQUANTA_MB) {
      setGrande({ messaggio: "Il file supera i 50 MB.", errori: { file: "Il file supera i 50 MB." } });
      return;
    }
    void caricaGrande(file, dati);
  }

  const occupato = inAttesa || inviaGrande;
  return (
    <form ref={modulo} action={invia} onSubmit={prima} className={stili.modulo}>
      {attuale.messaggio ? <Avviso tipo="errore" ruolo="alert" titolo={attuale.messaggio} /> : null}
      {attuale.ok && attuale.conferma ? <Avviso tipo="successo" ruolo="status" titolo={attuale.conferma} /> : null}
      {Object.entries(legame).map(([nome, valore]) => (
        <input key={nome} type="hidden" name={nome} value={valore} />
      ))}
      <input type="hidden" name="percorso" value={percorso} />
      <CaricaFile
        nome="file"
        etichetta="File"
        aiuto="PDF, foto, Word, Excel, XML, CSV o testo, fino a 50 MB."
        accetta=".pdf,image/*,.docx,.xlsx,.xml,.csv,.txt"
        errore={attuale.errori?.file}
        obbligatorio
      />
      <GrigliaCampi>
        <Campo
          etichetta="Titolo"
          nome="titolo"
          defaultValue={scritto?.titolo}
          errore={attuale.errori?.titolo}
          maxLength={200}
          larghezza="due-terzi"
          required
        />
        <Selezione
          etichetta="Tipo"
          nome="tipo"
          opzioni={tipi}
          defaultValue={scritto?.tipo ?? tipoPredefinito}
          errore={attuale.errori?.tipo}
          larghezza="terzo"
        />
        <CampoData
          etichetta="Data del documento"
          nome="dataDocumento"
          defaultValue={scritto?.dataDocumento}
          facoltativo
          errore={attuale.errori?.dataDocumento}
        />
      </GrigliaCampi>
      <input type="hidden" name="visibileCollaboratori" value="1" />
      {visibilita?.cliente ? (
        <Casella etichetta="Visibile al cliente nella sua area" nome="visibileCliente" defaultChecked={scritto?.visibileCliente === "1"} />
      ) : null}
      {visibilita?.investitori ? (
        <Casella
          etichetta="Visibile agli investitori dell'operazione"
          nome="visibileInvestitori"
          defaultChecked={scritto?.visibileInvestitori === "1"}
          aiuto={aiutoInvestitori(investitori.length > 0)}
        />
      ) : null}
      {visibilita?.investitori && investitori.length > 0 ? (
        <Selezione
          etichetta="Di quale investitore è"
          nome="contattoId"
          opzioni={investitori}
          vuota="Di tutta l'operazione"
          defaultValue={scritto?.contattoId ?? ""}
          errore={attuale.errori?.contattoId}
          aiuto="Per un contratto, una ricevuta o un estratto conto visibile agli investitori la persona va scelta: nella sua area lo vedrà solo lei."
          facoltativo
          larghezza="due-terzi"
        />
      ) : null}
      <div>
        <Pulsante type="submit" variante="secondario" disabled={occupato}>
          {occupato ? "Caricamento…" : "Carica"}
        </Pulsante>
      </div>
    </form>
  );
}
