// Pezzi comuni alle pagine Renovation: le schede che passano da una vista all'altra, le etichette
// degli stati (parola e tono, non solo colore), cliente e cantiere con il loro collegamento, come
// in tutto il gestionale, l'avviso del listino di esempio e la frase del consulente.
import Link from "next/link";
import type { RisultatoFeeProjectManagement } from "@/conti";
import { Avviso, EtichettaStato, Importo, Percentuale, Schede, Tabella, type Colonna } from "@/ui";
import {
  FRASE_CONSULENTE,
  NOMI_STATI_CLIENTE,
  NOMI_STATI_INCARICO,
  NOMI_STATI_OFFERTA,
  NOMI_STATI_TRANCHE,
  TONI_STATI_CLIENTE,
  TONI_STATI_INCARICO,
  TONI_STATI_OFFERTA,
  TONI_STATI_TRANCHE,
  type StatoCliente,
  type StatoIncarico,
  type StatoOfferta,
  type StatoTranche,
} from "./valori";
import stili from "./renovation.module.css";

export function SchedeRenovation({ attiva, conteggi }: { attiva: string; conteggi?: { clienti?: number; offerte?: number; incarichi?: number } }) {
  return (
    <Schede
      etichetta="Viste di Ragoni Renovation"
      attiva={attiva}
      schede={[
        { etichetta: "Clienti", href: "/renovation", conteggio: conteggi?.clienti },
        { etichetta: "Offerte", href: "/renovation/offerte", conteggio: conteggi?.offerte },
        { etichetta: "Incarichi", href: "/renovation/incarichi", conteggio: conteggi?.incarichi },
        { etichetta: "Listino", href: "/renovation/listino" },
      ]}
    />
  );
}

export function EtichettaCliente({ stato }: { stato: StatoCliente }) {
  return <EtichettaStato tono={TONI_STATI_CLIENTE[stato]}>{NOMI_STATI_CLIENTE[stato]}</EtichettaStato>;
}

export function EtichettaOfferta({ stato }: { stato: StatoOfferta }) {
  return <EtichettaStato tono={TONI_STATI_OFFERTA[stato]}>{NOMI_STATI_OFFERTA[stato]}</EtichettaStato>;
}

export function EtichettaIncarico({ stato }: { stato: StatoIncarico }) {
  return <EtichettaStato tono={TONI_STATI_INCARICO[stato]}>{NOMI_STATI_INCARICO[stato]}</EtichettaStato>;
}

export function EtichettaTranche({ stato }: { stato: StatoTranche }) {
  return <EtichettaStato tono={TONI_STATI_TRANCHE[stato]}>{NOMI_STATI_TRANCHE[stato]}</EtichettaStato>;
}

/** Il nome del cliente, che porta alla sua scheda; sotto, un dettaglio (zona, numero dell'offerta). */
export function NomeCliente({ id, nome, dettaglio, collegamento = true }: { id: string; nome: string; dettaglio?: string | null; collegamento?: boolean }) {
  return (
    <span className={stili.persona}>
      {collegamento ? <Link href={`/renovation/clienti/${id}`}>{nome}</Link> : <span>{nome}</span>}
      {dettaglio ? <span className={stili.dettagli}>{dettaglio}</span> : null}
    </span>
  );
}

/**
 * Il cantiere come lo mostra il modulo Cantieri («RR-004 · Città Esempio - Via delle Prove 1»): lo
 * stesso pezzo, così codice e nome sono identici ovunque e il codice porta alla scheda.
 */
export { NomeCantiere, Stato as StatoCantiere } from "../cantieri/_parti/parti";

/** I parametri (listino, dati della società) che sono ancora quelli di esempio della migrazione. */
export function AvvisoEsempio({ gruppi }: { gruppi: readonly string[] }) {
  if (gruppi.length === 0) return null;
  const quali = gruppi.length === 1 ? `Il gruppo «${gruppi[0]}» è ancora quello` : `I gruppi «${gruppi.join("» e «")}» sono ancora quelli`;
  return (
    <Avviso tipo="attenzione" titolo="Valori di esempio" variante="striscia">
      {quali} di esempio: prezzi, percentuali e IVA non sono quelli veri. L&apos;amministratore li imposta in Impostazioni › Parametri.
    </Avviso>
  );
}

/** Ragoni Renovation è consulente: lo si dice dove si parla di offerte e incarichi. */
export function FraseConsulente() {
  return <p className={stili.consulente}>{FRASE_CONSULENTE}</p>;
}

type Scaglione = RisultatoFeeProjectManagement["dettaglio"][number];

const COLONNE_SCAGLIONI: Colonna<Scaglione>[] = [
  {
    chiave: "scaglione",
    titolo: "Parte del budget",
    principale: true,
    cella: (s) =>
      s.fino === null ? (
        <>
          oltre <Importo valore={s.da} decimali={0} />
        </>
      ) : s.da === 0 ? (
        <>
          fino a <Importo valore={s.fino} decimali={0} />
        </>
      ) : (
        <>
          da <Importo valore={s.da} decimali={0} /> a <Importo valore={s.fino} decimali={0} />
        </>
      ),
  },
  { chiave: "aliquota", titolo: "Aliquota", tipo: "numero", cella: (s) => <Percentuale frazione={s.aliquota} decimali={2} minimiDecimali={0} /> },
  { chiave: "imponibile", titolo: "Budget nello scaglione", tipo: "numero", cella: (s) => <Importo valore={s.imponibile} decimali={0} /> },
  { chiave: "fee", titolo: "Fee", tipo: "numero", cella: (s) => <Importo valore={s.fee} /> },
];

/** La fee di project management scaglione per scaglione, come la calcola il motore (marginale). */
export function TabellaScaglioni({ fee, didascalia }: { fee: RisultatoFeeProjectManagement; didascalia: string }) {
  return (
    <Tabella
      didascalia={didascalia}
      colonne={COLONNE_SCAGLIONI}
      righe={fee.dettaglio}
      chiave={(s) => String(s.da)}
      densa
      totali={{ fee: <Importo valore={fee.feeScaglioni} /> }}
      etichettaTotali="Fee a scaglioni"
      nota={
        <div className={stili.legenda}>
          <p>
            Ogni aliquota vale solo sulla parte del budget del suo scaglione. Minimo del listino: <Importo valore={fee.minimo} />
            {fee.minimoApplicato ? ", ed è questo che si applica." : "."}
          </p>
        </div>
      }
    />
  );
}
