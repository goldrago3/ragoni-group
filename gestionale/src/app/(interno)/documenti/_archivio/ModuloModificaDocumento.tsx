"use client";
// La modifica di un documento (solo interni): titolo, tipo, data, che cosa riguarda e chi lo vede.
// Le foto di un sopralluogo o del diario di cantiere tengono i loro legami (li decide la pagina
// da cui vengono): qui si vedono ma non si cambiano. Il file non si sostituisce: se è sbagliato,
// se ne carica uno nuovo e questo si elimina.
import Link from "next/link";
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { Campo, CampoData, Casella, GrigliaCampi, Gruppo, Pulsante, Selezione, type Opzione } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { modificaDocumentoAzione } from "./azioni";
import { NOMI_CAMPI_DOCUMENTO } from "./tipi";
import stili from "./archivio.module.css";

export interface ValoriDocumento {
  id: string;
  titolo: string;
  tipo: string;
  dataDocumento: string | null;
  beneId: string | null;
  operazioneId: string | null;
  cantiereId: string | null;
  contattoId: string | null;
  visibileCliente: boolean;
  visibileInvestitori: boolean;
  visibileCollaboratori: boolean;
}

export interface ScelteLegame {
  beni: readonly Opzione[];
  operazioni: readonly Opzione[];
  cantieri: readonly Opzione[];
  persone: readonly Opzione[];
}

export interface ModuloModificaDocumentoProps {
  documento: ValoriDocumento;
  tipi: readonly Opzione[];
  scelte: ScelteLegame;
  /** Foto di un sopralluogo o del diario: i legami restano quelli. */
  legamiBloccati: boolean;
  /** Dove tornare con «Annulla». */
  annulla: string;
}

/** Se l'opzione attuale non è tra le scelte (archiviata, o troppe), la si aggiunge: non si perde il legame salvando. */
function conAttuale(opzioni: readonly Opzione[], attuale: string | null, etichetta: string): readonly Opzione[] {
  if (!attuale || opzioni.some((o) => o.valore === attuale)) return opzioni;
  return [{ valore: attuale, etichetta }, ...opzioni];
}

export function ModuloModificaDocumento({ documento, tipi, scelte, legamiBloccati, annulla }: ModuloModificaDocumentoProps) {
  const [stato, invia, inAttesa] = useActionState(modificaDocumentoAzione, STATO_VUOTO);
  const valori = stato.valori;
  const testo = (nome: string, attuale: string | null) => valori?.[nome] ?? attuale ?? "";
  const spuntata = (nome: string, attuale: boolean) => (valori ? valori[nome] === "1" : attuale);
  const errori = stato.errori ?? {};

  return (
    <form action={invia} className={stili.modulo}>
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_DOCUMENTO} />
      <input type="hidden" name="documento" value={documento.id} />
      <GrigliaCampi>
        <Campo
          id={idCampo("titolo")}
          etichetta="Titolo"
          nome="titolo"
          defaultValue={testo("titolo", documento.titolo)}
          errore={errori.titolo}
          maxLength={200}
          larghezza="due-terzi"
          required
        />
        <Selezione
          id={idCampo("tipo")}
          etichetta="Tipo"
          nome="tipo"
          opzioni={tipi}
          defaultValue={testo("tipo", documento.tipo)}
          errore={errori.tipo}
          larghezza="terzo"
        />
        <CampoData
          id={idCampo("dataDocumento")}
          etichetta="Data del documento"
          nome="dataDocumento"
          defaultValue={testo("dataDocumento", documento.dataDocumento)}
          errore={errori.dataDocumento}
          aiuto="La data scritta sul documento, se c'è. Senza, vale quella del caricamento."
          facoltativo
        />
      </GrigliaCampi>

      {legamiBloccati ? (
        <>
          {documento.beneId ? <input type="hidden" name="beneId" value={documento.beneId} /> : null}
          {documento.operazioneId ? <input type="hidden" name="operazioneId" value={documento.operazioneId} /> : null}
          {documento.cantiereId ? <input type="hidden" name="cantiereId" value={documento.cantiereId} /> : null}
          {documento.contattoId ? <input type="hidden" name="contattoId" value={documento.contattoId} /> : null}
          <p className={stili.nota}>È una foto di un sopralluogo o del diario di cantiere: resta legata a dove è stata scattata.</p>
        </>
      ) : (
        <Gruppo legenda="Riguarda" descrizione="Almeno una cosa. Il documento compare nella scheda di ognuna.">
          {errori.legame ? (
            <p id={idCampo("legame")} className={stili.errore} tabIndex={-1}>
              {errori.legame}
            </p>
          ) : null}
          <GrigliaCampi>
            <Selezione
              id={idCampo("beneId")}
              etichetta="Immobile"
              nome="beneId"
              vuota="Nessuno"
              opzioni={conAttuale(scelte.beni, documento.beneId, "Immobile attuale")}
              defaultValue={testo("beneId", documento.beneId)}
              errore={errori.beneId}
              larghezza="meta"
            />
            <Selezione
              id={idCampo("operazioneId")}
              etichetta="Operazione"
              nome="operazioneId"
              vuota="Nessuna"
              opzioni={conAttuale(scelte.operazioni, documento.operazioneId, "Operazione attuale")}
              defaultValue={testo("operazioneId", documento.operazioneId)}
              errore={errori.operazioneId}
              larghezza="meta"
            />
            <Selezione
              id={idCampo("cantiereId")}
              etichetta="Cantiere"
              nome="cantiereId"
              vuota="Nessuno"
              opzioni={conAttuale(scelte.cantieri, documento.cantiereId, "Cantiere attuale")}
              defaultValue={testo("cantiereId", documento.cantiereId)}
              errore={errori.cantiereId}
              larghezza="meta"
            />
            <Selezione
              id={idCampo("contattoId")}
              etichetta="Persona"
              nome="contattoId"
              vuota="Nessuna"
              opzioni={conAttuale(scelte.persone, documento.contattoId, "Persona attuale")}
              defaultValue={testo("contattoId", documento.contattoId)}
              errore={errori.contattoId}
              larghezza="meta"
            />
          </GrigliaCampi>
        </Gruppo>
      )}

      <Gruppo legenda="Chi lo vede, oltre a noi" descrizione="Il cliente e i collaboratori lo vedono solo se riguarda un loro cantiere; gli investitori se riguarda la loro operazione.">
        <Casella etichetta="Il cliente, nella sua area" nome="visibileCliente" defaultChecked={spuntata("visibileCliente", documento.visibileCliente)} />
        <Casella
          etichetta="Gli investitori, nella loro area"
          nome="visibileInvestitori"
          defaultChecked={spuntata("visibileInvestitori", documento.visibileInvestitori)}
        />
        <Casella
          etichetta="I collaboratori assegnati al cantiere"
          nome="visibileCollaboratori"
          defaultChecked={spuntata("visibileCollaboratori", documento.visibileCollaboratori)}
        />
      </Gruppo>

      <div className={stili.comandi}>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva"}
        </Pulsante>
        <Link href={annulla} className={stili.collegamento}>
          Annulla
        </Link>
      </div>
    </form>
  );
}
