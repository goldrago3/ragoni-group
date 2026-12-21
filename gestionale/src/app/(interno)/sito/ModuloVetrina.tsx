"use client";
// I moduli della vetrina del sito: un immobile in vendita o in affitto, un progetto fatto. Prima
// quello che si vede nell'elenco del sito (titolo, città, numeri, due righe), poi il testo della
// pagina e la traduzione inglese, per ultimo l'indirizzo della pagina e la pubblicazione.
// Una colonna sola sul telefono.
import Link from "next/link";
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, Campo, CampoData, CampoImporto, CampoNumero, Casella, GrigliaCampi, Gruppo, Pulsante, Selezione } from "@/ui";
import { RiepilogoErrori } from "../_parti/RiepilogoErrori";
import { idCampo } from "../_parti/valori";
import { scriviImmobileSitoAzione, scriviProgettoSitoAzione } from "./azioni-vetrina";
import {
  CONTRATTI,
  INTERVENTI,
  NOMI_CONTRATTI,
  NOMI_INTERVENTI,
  NOMI_STATI_VETRINA,
  NOMI_TIPI_VETRINA,
  STATI_VETRINA,
  TIPI_VETRINA,
} from "./valori";
import stili from "./sito.module.css";

export type ValoriVetrina = Record<string, string>;

const NOMI_IMMOBILE = {
  titolo: "Titolo",
  contratto: "Contratto",
  stato: "Stato",
  citta: "Città",
  tipo: "Tipo",
  mq: "Superficie",
  sintesi: "Sintesi",
  slug: "Indirizzo della pagina",
} as const;

export function ModuloImmobileSito({ valori, annulla }: { valori: ValoriVetrina; annulla: string }) {
  const [stato, invia, inAttesa] = useActionState(scriviImmobileSitoAzione, STATO_VUOTO);
  const v = (nome: string) => stato.valori?.[nome] ?? valori[nome] ?? "";
  const e = stato.errori ?? {};
  return (
    <form action={invia} className={stili.modulo}>
      <RiepilogoErrori stato={stato} nomi={NOMI_IMMOBILE} />
      {valori.id ? <input type="hidden" name="id" value={valori.id} /> : null}
      <Gruppo legenda="Nell'elenco del sito">
        <GrigliaCampi>
          <Campo id={idCampo("titolo")} etichetta="Titolo" nome="titolo" defaultValue={v("titolo")} errore={e.titolo} maxLength={200} larghezza="piena" required />
          <Selezione id={idCampo("contratto")} etichetta="Contratto" nome="contratto" opzioni={CONTRATTI.map((c) => ({ valore: c, etichetta: NOMI_CONTRATTI[c] }))} defaultValue={v("contratto") || "vendita"} errore={e.contratto} larghezza="meta" />
          <Selezione id={idCampo("stato")} etichetta="Stato" nome="stato" opzioni={STATI_VETRINA.map((s) => ({ valore: s, etichetta: NOMI_STATI_VETRINA[s] }))} defaultValue={v("stato") || "disponibile"} errore={e.stato} larghezza="meta" />
          <Selezione id={idCampo("tipo")} etichetta="Tipo" nome="tipo" opzioni={TIPI_VETRINA.map((t) => ({ valore: t, etichetta: NOMI_TIPI_VETRINA[t] }))} defaultValue={v("tipo") || "appartamento"} errore={e.tipo} larghezza="meta" />
          <Campo id={idCampo("citta")} etichetta="Città" nome="citta" defaultValue={v("citta")} errore={e.citta} maxLength={80} larghezza="meta" required />
          <Campo id={idCampo("zona")} etichetta="Zona" nome="zona" defaultValue={v("zona")} errore={e.zona} maxLength={80} facoltativo larghezza="meta" />
          <Campo id={idCampo("indirizzo")} etichetta="Indirizzo" nome="indirizzo" defaultValue={v("indirizzo")} errore={e.indirizzo} maxLength={200} facoltativo larghezza="meta" aiuto="Si vede sul sito: lascialo vuoto se non vuoi mostrarlo." />
          <CampoNumero id={idCampo("mq")} etichetta="Superficie" nome="mq" suffisso="mq" defaultValue={v("mq")} errore={e.mq} larghezza="terzo" required />
          <CampoNumero id={idCampo("locali")} etichetta="Locali" nome="locali" decimali={false} defaultValue={v("locali")} errore={e.locali} facoltativo larghezza="terzo" />
          <CampoNumero id={idCampo("bagni")} etichetta="Bagni" nome="bagni" decimali={false} defaultValue={v("bagni")} errore={e.bagni} facoltativo larghezza="terzo" />
          <Campo id={idCampo("piano")} etichetta="Piano" nome="piano" defaultValue={v("piano")} errore={e.piano} maxLength={40} facoltativo larghezza="terzo" />
          <Campo id={idCampo("classeEnergetica")} etichetta="Classe energetica" nome="classeEnergetica" defaultValue={v("classeEnergetica")} errore={e.classeEnergetica} maxLength={10} facoltativo larghezza="terzo" />
          <CampoImporto id={idCampo("prezzo")} etichetta="Prezzo" nome="prezzo" defaultValue={v("prezzo")} errore={e.prezzo} facoltativo larghezza="terzo" aiuto="Per l'affitto il canone al mese. Vuoto = «Prezzo su richiesta»." />
          <AreaTesto id={idCampo("sintesi")} etichetta="Sintesi" nome="sintesi" righe={2} defaultValue={v("sintesi")} errore={e.sintesi} maxLength={400} larghezza="piena" aiuto="Due righe: si leggono nell'elenco degli immobili." />
        </GrigliaCampi>
      </Gruppo>
      <Gruppo legenda="La pagina dell'immobile">
        <GrigliaCampi>
          <AreaTesto id={idCampo("testo")} etichetta="Testo" nome="testo" righe={8} defaultValue={v("testo")} errore={e.testo} maxLength={20000} facoltativo larghezza="piena" />
        </GrigliaCampi>
      </Gruppo>
      <Gruppo legenda="In inglese" descrizione="Per la versione inglese del sito; vuoto = si mostra l'italiano.">
        <GrigliaCampi>
          <Campo id={idCampo("titoloEn")} etichetta="Titolo in inglese" nome="titoloEn" defaultValue={v("titoloEn")} errore={e.titoloEn} maxLength={200} facoltativo larghezza="piena" />
          <AreaTesto id={idCampo("sintesiEn")} etichetta="Sintesi in inglese" nome="sintesiEn" righe={2} defaultValue={v("sintesiEn")} errore={e.sintesiEn} maxLength={400} facoltativo larghezza="piena" />
          <AreaTesto id={idCampo("testoEn")} etichetta="Testo in inglese" nome="testoEn" righe={6} defaultValue={v("testoEn")} errore={e.testoEn} maxLength={20000} facoltativo larghezza="piena" />
        </GrigliaCampi>
      </Gruppo>
      <Gruppo legenda="Pubblicazione">
        <GrigliaCampi>
          <Campo id={idCampo("slug")} etichetta="Indirizzo della pagina" nome="slug" prefisso="/immobili/" defaultValue={v("slug")} errore={e.slug} maxLength={120} facoltativo larghezza="piena" aiuto="Vuoto = nasce dal titolo. Cambialo solo se serve: i link già mandati smettono di funzionare." />
          <CampoData id={idCampo("pubblicatoIl")} etichetta="Data dell'annuncio" nome="pubblicatoIl" defaultValue={v("pubblicatoIl")} errore={e.pubblicatoIl} facoltativo larghezza="meta" />
          <Casella etichetta="Pubblicato sul sito" nome="pubblicato" defaultChecked={v("pubblicato") === "1"} aiuto="Spunta quando è pronto: da quel momento chiunque lo vede sul sito." />
        </GrigliaCampi>
      </Gruppo>
      <div className={stili.comandi}>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvo…" : valori.id ? "Salva" : "Aggiungi alla vetrina"}
        </Pulsante>
        <Link href={annulla}>Annulla</Link>
      </div>
    </form>
  );
}

const NOMI_PROGETTO = {
  titolo: "Titolo",
  citta: "Città",
  intervento: "Intervento",
  mq: "Superficie",
  durataMesi: "Durata",
  anno: "Anno",
  sintesi: "Sintesi",
  slug: "Indirizzo della pagina",
} as const;

export function ModuloProgettoSito({ valori, annulla }: { valori: ValoriVetrina; annulla: string }) {
  const [stato, invia, inAttesa] = useActionState(scriviProgettoSitoAzione, STATO_VUOTO);
  const v = (nome: string) => stato.valori?.[nome] ?? valori[nome] ?? "";
  const e = stato.errori ?? {};
  return (
    <form action={invia} className={stili.modulo}>
      <RiepilogoErrori stato={stato} nomi={NOMI_PROGETTO} />
      {valori.id ? <input type="hidden" name="id" value={valori.id} /> : null}
      <Gruppo legenda="Nell'elenco del sito">
        <GrigliaCampi>
          <Campo id={idCampo("titolo")} etichetta="Titolo" nome="titolo" defaultValue={v("titolo")} errore={e.titolo} maxLength={200} larghezza="piena" required />
          <Campo id={idCampo("citta")} etichetta="Città" nome="citta" defaultValue={v("citta")} errore={e.citta} maxLength={80} larghezza="meta" required />
          <Selezione id={idCampo("intervento")} etichetta="Intervento" nome="intervento" opzioni={INTERVENTI.map((i) => ({ valore: i, etichetta: NOMI_INTERVENTI[i] }))} defaultValue={v("intervento") || "ristrutturazione_completa"} errore={e.intervento} larghezza="meta" />
          <CampoNumero id={idCampo("mq")} etichetta="Superficie" nome="mq" suffisso="mq" defaultValue={v("mq")} errore={e.mq} larghezza="terzo" required />
          <CampoNumero id={idCampo("durataMesi")} etichetta="Durata" nome="durataMesi" suffisso="mesi" defaultValue={v("durataMesi")} errore={e.durataMesi} larghezza="terzo" required />
          <CampoNumero id={idCampo("anno")} etichetta="Anno" nome="anno" decimali={false} defaultValue={v("anno")} errore={e.anno} larghezza="terzo" required />
          <CampoNumero id={idCampo("unitaPrima")} etichetta="Unità prima" nome="unitaPrima" decimali={false} defaultValue={v("unitaPrima")} errore={e.unitaPrima} facoltativo larghezza="meta" aiuto="Solo per i frazionamenti." />
          <CampoNumero id={idCampo("unitaDopo")} etichetta="Unità dopo" nome="unitaDopo" decimali={false} defaultValue={v("unitaDopo")} errore={e.unitaDopo} facoltativo larghezza="meta" />
          <AreaTesto id={idCampo("sintesi")} etichetta="Sintesi" nome="sintesi" righe={2} defaultValue={v("sintesi")} errore={e.sintesi} maxLength={400} larghezza="piena" aiuto="Due righe: si leggono nell'elenco dei progetti." />
        </GrigliaCampi>
      </Gruppo>
      <Gruppo legenda="La pagina del progetto">
        <GrigliaCampi>
          <AreaTesto id={idCampo("testo")} etichetta="Testo" nome="testo" righe={8} defaultValue={v("testo")} errore={e.testo} maxLength={20000} facoltativo larghezza="piena" />
        </GrigliaCampi>
      </Gruppo>
      <Gruppo legenda="In inglese" descrizione="Per la versione inglese del sito; vuoto = si mostra l'italiano.">
        <GrigliaCampi>
          <Campo id={idCampo("titoloEn")} etichetta="Titolo in inglese" nome="titoloEn" defaultValue={v("titoloEn")} errore={e.titoloEn} maxLength={200} facoltativo larghezza="piena" />
          <AreaTesto id={idCampo("sintesiEn")} etichetta="Sintesi in inglese" nome="sintesiEn" righe={2} defaultValue={v("sintesiEn")} errore={e.sintesiEn} maxLength={400} facoltativo larghezza="piena" />
          <AreaTesto id={idCampo("testoEn")} etichetta="Testo in inglese" nome="testoEn" righe={6} defaultValue={v("testoEn")} errore={e.testoEn} maxLength={20000} facoltativo larghezza="piena" />
        </GrigliaCampi>
      </Gruppo>
      <Gruppo legenda="Pubblicazione">
        <GrigliaCampi>
          <Campo id={idCampo("slug")} etichetta="Indirizzo della pagina" nome="slug" prefisso="/progetti/" defaultValue={v("slug")} errore={e.slug} maxLength={120} facoltativo larghezza="piena" aiuto="Vuoto = nasce dal titolo. Cambialo solo se serve: i link già mandati smettono di funzionare." />
          <Casella etichetta="Pubblicato sul sito" nome="pubblicato" defaultChecked={v("pubblicato") === "1"} aiuto="Spunta quando è pronto: da quel momento chiunque lo vede sul sito." />
        </GrigliaCampi>
      </Gruppo>
      <div className={stili.comandi}>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvo…" : valori.id ? "Salva" : "Aggiungi ai progetti"}
        </Pulsante>
        <Link href={annulla}>Annulla</Link>
      </div>
    </form>
  );
}
