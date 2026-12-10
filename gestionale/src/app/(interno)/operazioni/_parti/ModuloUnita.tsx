"use client";
// Un'unità in vendita: nome, superficie, prezzo atteso e di listino, stato (in vendita, proposta,
// compromesso, rogito), date, prezzo realizzato e acquirente dalla rubrica.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, Campo, CampoData, CampoImporto, CampoNumero, GrigliaCampi, Gruppo, Pila, Pulsante, Selezione, type GruppoOpzioni } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { salvaUnitaAzione } from "../azioni";
import { NOMI_CAMPI_UNITA } from "../tipi";
import { NOMI_STATI_UNITA, STATI_UNITA } from "../valori";

const OPZIONI_STATI = STATI_UNITA.map((s) => ({ valore: s, etichetta: NOMI_STATI_UNITA[s] }));

export function ModuloUnita({
  operazioneId,
  unitaId,
  contatti,
  iniziali,
  annulla,
}: {
  operazioneId: string;
  unitaId?: string;
  contatti: readonly GruppoOpzioni[];
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
}) {
  const [stato, invia, inAttesa] = useActionState(salvaUnitaAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};
  return (
    <form action={invia} noValidate>
      <input type="hidden" name="id" value={operazioneId} />
      {unitaId ? <input type="hidden" name="unita" value={unitaId} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_UNITA} />
      <Pila spazio="sezioni">
        <Gruppo legenda="L'unità">
          <GrigliaCampi>
            <Campo id={idCampo("nome")} etichetta="Nome dell'unità" nome="nome" larghezza="meta" maxLength={80} defaultValue={valori.nome} errore={errori.nome} placeholder="Unità A" required />
            <CampoNumero id={idCampo("mq")} etichetta="Superficie" nome="mq" larghezza="quarto" suffisso="m²" defaultValue={valori.mq} errore={errori.mq} facoltativo />
            <Selezione id={idCampo("stato")} etichetta="Stato" nome="stato" larghezza="quarto" opzioni={OPZIONI_STATI} defaultValue={valori.stato ?? "progetto"} errore={errori.stato} required />
            <CampoImporto
              id={idCampo("prezzoAtteso")}
              etichetta="Prezzo atteso"
              nome="prezzoAtteso"
              larghezza="meta"
              defaultValue={valori.prezzoAtteso}
              errore={errori.prezzoAtteso}
              aiuto="Quello del piano: serve al confronto con il previsto."
              facoltativo
            />
            <CampoImporto
              id={idCampo("prezzoListino")}
              etichetta="Prezzo di listino"
              nome="prezzoListino"
              larghezza="meta"
              defaultValue={valori.prezzoListino}
              errore={errori.prezzoListino}
              aiuto="Quello dell'annuncio."
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>
        <Gruppo legenda="La vendita" descrizione="Le date servono dallo stato in poi: proposta, compromesso, rogito.">
          <GrigliaCampi>
            <CampoData id={idCampo("dataProposta")} etichetta="Data della proposta" nome="dataProposta" defaultValue={valori.dataProposta} errore={errori.dataProposta} facoltativo />
            <CampoData
              id={idCampo("dataPreliminare")}
              etichetta="Data del compromesso"
              nome="dataPreliminare"
              defaultValue={valori.dataPreliminare}
              errore={errori.dataPreliminare}
              facoltativo
            />
            <CampoData id={idCampo("dataRogito")} etichetta="Data del rogito" nome="dataRogito" defaultValue={valori.dataRogito} errore={errori.dataRogito} facoltativo />
            <CampoImporto
              id={idCampo("prezzoVendita")}
              etichetta="Prezzo di vendita"
              nome="prezzoVendita"
              larghezza="meta"
              defaultValue={valori.prezzoVendita}
              errore={errori.prezzoVendita}
              aiuto="Il prezzo del rogito: obbligatorio quando l'unità è venduta."
              facoltativo
            />
            <Selezione
              id={idCampo("acquirenteId")}
              etichetta="Acquirente"
              nome="acquirenteId"
              larghezza="meta"
              vuota="Non ancora"
              opzioni={contatti}
              defaultValue={valori.acquirenteId ?? ""}
              errore={errori.acquirenteId}
              facoltativo
            />
            <AreaTesto id={idCampo("note")} etichetta="Note" nome="note" righe={3} maxLength={2000} defaultValue={valori.note} errore={errori.note} facoltativo />
          </GrigliaCampi>
        </Gruppo>
      </Pila>
      <BarraAzioni>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : unitaId ? "Salva l'unità" : "Aggiungi l'unità"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
