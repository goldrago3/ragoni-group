"use client";
// Il modulo di una scadenza scritta a mano: che cosa, quando, di che tipo, quanto (se sono soldi),
// che cosa riguarda (un'operazione, un cantiere o un immobile: la voce porta lì) e due righe di
// note. Una colonna sola: sul telefono si compila dall'alto in basso.
import Link from "next/link";
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, Campo, CampoData, CampoImporto, GrigliaCampi, Pulsante, Selezione, type GruppoOpzioni, type Opzione } from "@/ui";
import { RiepilogoErrori } from "../_parti/RiepilogoErrori";
import { idCampo } from "../_parti/valori";
import { scriviScadenzaAzione } from "./azioni";
import { NOMI_CAMPI_SCADENZA } from "./tipi";
import stili from "./scadenze.module.css";

/** I valori del modulo, già scritti come testo (l'importo all'italiana: «1.250,5»). */
export interface ValoriScadenza {
  /** Assente per una scadenza nuova. */
  id?: string;
  titolo: string;
  data: string;
  tipo: string;
  importo: string;
  /** «operazione:<id>», «cantiere:<id>», «bene:<id>» o vuoto. */
  legame: string;
  note: string;
}

export interface ModuloScadenzaProps {
  valori: ValoriScadenza;
  tipi: readonly Opzione[];
  legami: readonly GruppoOpzioni[];
  /** Dove tornare con «Annulla». */
  annulla: string;
}

export function ModuloScadenza({ valori: iniziali, tipi, legami, annulla }: ModuloScadenzaProps) {
  const [stato, invia, inAttesa] = useActionState(scriviScadenzaAzione, STATO_VUOTO);
  const scritti = stato.valori;
  // Dopo un errore, quello che si era scritto; altrimenti i valori di partenza.
  const testo = (nome: keyof ValoriScadenza) => scritti?.[nome] ?? iniziali[nome] ?? "";
  const errori = stato.errori ?? {};

  return (
    <form action={invia} className={stili.modulo}>
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_SCADENZA} />
      {iniziali.id ? <input type="hidden" name="scadenza" value={iniziali.id} /> : null}
      <GrigliaCampi>
        <Campo
          id={idCampo("titolo")}
          etichetta="Che cosa"
          nome="titolo"
          defaultValue={testo("titolo")}
          errore={errori.titolo}
          aiuto="Per esempio «Rata IMU», «Saldo all'impresa», «Rinnovo assicurazione»."
          maxLength={200}
          larghezza="piena"
          required
        />
        <CampoData id={idCampo("data")} etichetta="Data" nome="data" defaultValue={testo("data")} errore={errori.data} larghezza="meta" required />
        <Selezione id={idCampo("tipo")} etichetta="Tipo" nome="tipo" opzioni={tipi} defaultValue={testo("tipo")} errore={errori.tipo} larghezza="meta" />
        <CampoImporto
          id={idCampo("importo")}
          etichetta="Importo"
          nome="importo"
          decimali
          defaultValue={testo("importo")}
          errore={errori.importo}
          aiuto="Per pagamenti e incassi: entra nei totali in cima allo scadenzario."
          facoltativo
          larghezza="meta"
        />
        <Selezione
          id={idCampo("legame")}
          etichetta="Riguarda"
          nome="legame"
          vuota="Niente in particolare"
          opzioni={legami}
          defaultValue={testo("legame")}
          errore={errori.legame}
          aiuto="Dallo scadenzario si va dritti alla sua scheda."
          facoltativo
          larghezza="piena"
        />
        <AreaTesto
          id={idCampo("note")}
          etichetta="Note"
          nome="note"
          righe={3}
          defaultValue={testo("note")}
          errore={errori.note}
          maxLength={1000}
          facoltativo
          larghezza="piena"
        />
      </GrigliaCampi>
      <div className={stili.comandi}>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvo…" : iniziali.id ? "Salva" : "Aggiungi la scadenza"}
        </Pulsante>
        <Link href={annulla} className={stili.collegamento}>
          Annulla
        </Link>
      </div>
    </form>
  );
}
