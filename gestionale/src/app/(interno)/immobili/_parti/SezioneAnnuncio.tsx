// La sezione «Annuncio» della scheda: i campi della Pipeline dell'immobile, con i comandi per
// cambiare stato (un tocco, anche dal telefono), modificare, archiviare con il motivo o rimettere
// in Pipeline (nello stato a cui eravamo arrivati o in un altro). Gli stessi comandi della riga
// della Pipeline: dopo il comando si torna qui.
import Link from "next/link";
import type { Utente } from "@/server/contesto";
import type { AnnuncioScheda, Bene } from "@/server/moduli/immobili";
import { Assente, Data, DataRelativa, Dato, ElencoDati, EtichettaStato, EtichettaStima, Importo, MenuAzioni, Pulsante, Sezione, VoceAzione } from "@/ui";
import { Storico } from "../../_parti/Storico";
import { cambiaStatoAzione, rimettiAzione } from "../../mercato/azioni";
import { Telefono } from "../../_parti/Telefono";
import { Email } from "../../mercato/parti";
import {
  collegamentoEsterno,
  giudizioPrezzo,
  motivoEvidenza,
  nomeDi,
  NOMI_CATEGORIE,
  NOMI_MOTIVI,
  NOMI_STATI,
  NOMI_STRUTTURE,
  sitoDi,
  STATI_VIVI,
  TONI_STATI,
  type StatoAnnuncio,
} from "../../mercato/valori";
import { maxStimato, NOMI_COLONNE_ANNUNCIO } from "../valori";
import stili from "../scheda.module.css";

function ComandiAnnuncio({ beneId, stato }: { beneId: string; stato: StatoAnnuncio }) {
  const torna = `/immobili/${beneId}`;
  const archiviato = stato === "archiviato";
  return (
    <div className={stili.comandi}>
      {archiviato ? (
        <form action={rimettiAzione} className={stili.comandoInLinea}>
          <input type="hidden" name="bene" value={beneId} />
          <input type="hidden" name="torna" value={torna} />
          <Pulsante type="submit" variante="secondario" icona="sinistra">
            Rimetti in Pipeline
          </Pulsante>
        </form>
      ) : null}
      {/* Da un archiviato si può anche tornare in uno stato diverso da quello a cui eravamo arrivati. */}
      <form action={cambiaStatoAzione} className={stili.comandoInLinea}>
        <input type="hidden" name="bene" value={beneId} />
        <input type="hidden" name="torna" value={torna} />
        <MenuAzioni etichetta="Cambia stato" allinea="sinistra">
          {STATI_VIVI.filter((s) => s !== stato).map((s) => (
            <VoceAzione key={s} type="submit" name="stato" value={s}>
              Passa a «{NOMI_STATI[s]}»
            </VoceAzione>
          ))}
        </MenuAzioni>
      </form>
      <Pulsante href={`/immobili/${beneId}/annuncio`} variante="filo" icona="matita">
        Modifica
      </Pulsante>
      {archiviato ? null : (
        <Pulsante href={`/immobili/${beneId}/archivia?torna=${encodeURIComponent(torna)}`} variante="filo">
          Archivia…
        </Pulsante>
      )}
    </div>
  );
}

export function SezioneAnnuncio({ utente, bene, annuncio, oggi }: { utente: Utente; bene: Bene; annuncio: AnnuncioScheda; oggi: string }) {
  const archiviato = annuncio.stato === "archiviato";
  const giudizio = giudizioPrezzo(annuncio.prezzoRichiesto, bene.offertaMax, bene.prezzoLimite);
  const evidenza = motivoEvidenza({ stato: annuncio.stato, quando: annuncio.quando }, oggi);
  const link = collegamentoEsterno(bene.link);
  const contatto = annuncio.contatto;
  const notaPrezzo =
    giudizio.parola ?? (annuncio.prezzoRichiesto !== null ? "Senza offerta max e prezzo limite non si giudica." : undefined);
  // Come i numeri in testa alla scheda: venuti da un calcolo sono stime, scritti a mano no.
  const stimati = maxStimato(bene.fonteMax);

  return (
    <Sezione
      titolo={archiviato ? "Annuncio (in Archivio)" : "Annuncio"}
      descrizione={archiviato ? "Fuori dalla Pipeline: si rimette con un comando, nello stato a cui eravamo arrivati." : "I campi della Pipeline del mercato libero."}
      azioni={<ComandiAnnuncio beneId={bene.id} stato={annuncio.stato} />}
    >
      <ElencoDati colonne={2}>
        <Dato termine="Stato" nota={evidenza ? `In evidenza: ${evidenza}.` : undefined}>
          <EtichettaStato tono={TONI_STATI[annuncio.stato]}>{NOMI_STATI[annuncio.stato]}</EtichettaStato>
        </Dato>
        <Dato termine="Struttura">{NOMI_STRUTTURE[annuncio.struttura]}</Dato>
        {archiviato ? (
          <>
            <Dato termine="Motivo">{nomeDi(NOMI_MOTIVI, annuncio.motivo) ?? <Assente />}</Dato>
            <Dato termine="Archiviato il">
              <Data valore={annuncio.archiviatoIl} />
            </Dato>
            <Dato termine="Fin dove eravamo arrivati" largo>
              {annuncio.statoPrima ? NOMI_STATI[annuncio.statoPrima] : <Assente />}
            </Dato>
          </>
        ) : null}
        <Dato termine="Prezzo richiesto" numero nota={notaPrezzo}>
          <Importo valore={annuncio.prezzoRichiesto} decimali={0} tono={giudizio.tono} descrizione={giudizio.parola ?? undefined} />
        </Dato>
        <Dato termine="Offerta max" numero nota={stimati && bene.offertaMax !== null ? <EtichettaStima /> : undefined}>
          <Importo valore={bene.offertaMax} decimali={0} />
        </Dato>
        <Dato termine="Prezzo limite" numero nota={stimati && bene.prezzoLimite !== null ? <EtichettaStima /> : undefined}>
          <Importo valore={bene.prezzoLimite} decimali={0} />
        </Dato>
        <Dato termine="Categoria">{nomeDi(NOMI_CATEGORIE, annuncio.categoria) ?? <Assente />}</Dato>
        <Dato termine="Prossima mossa" largo>
          {annuncio.prossimaMossa ?? <Assente />}
        </Dato>
        <Dato termine="Quando">
          {archiviato ? <Data valore={annuncio.quando} /> : <DataRelativa valore={annuncio.quando} tipo="scadenza" oggi={oggi} />}
        </Dato>
        <Dato termine="Contatto">
          {contatto ? (
            <span className={stili.voceCollegata}>
              <Link href={`/rubrica/${contatto.id}`}>{contatto.nome}</Link>
              {contatto.azienda ? <span className={stili.sotto}>{contatto.azienda}</span> : null}
              <Telefono numero={contatto.telefono} />
              <Email indirizzo={contatto.email} />
            </span>
          ) : (
            <Assente />
          )}
        </Dato>
        <Dato termine="Link dell'annuncio">
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer">
              {sitoDi(link)}
              <span className="solo-lettori"> (si apre in un&apos;altra finestra)</span>
            </a>
          ) : (
            <Assente />
          )}
        </Dato>
        <Dato termine="Fonte">{annuncio.fonte ?? <Assente />}</Dato>
        <Dato termine="In Pipeline dal">
          <Data valore={annuncio.creatoIl} />
        </Dato>
      </ElencoDati>
      <Storico utente={utente} tabella="annunci" rigaId={annuncio.id} nomi={NOMI_COLONNE_ANNUNCIO} />
    </Sezione>
  );
}
