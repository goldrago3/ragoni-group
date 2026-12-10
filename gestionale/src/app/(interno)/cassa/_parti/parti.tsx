// I pezzi piccoli delle pagine della cassa: le schede in testa, il nome di un'operazione e di un
// salvadanaio, l'etichetta del tipo, l'effetto in banca di un movimento. Senza dati né permessi:
// ricevono quello che la pagina ha già letto. Niente conti qui: l'effetto arriva dal motore.
import Link from "next/link";
import { Assente, EtichettaStato, Importo, Schede } from "@/ui";
import type { SalvadanaioBreve } from "@/server/moduli/cassa";
import { NOMI_TIPI, TONI_TIPI, type TipoMovimento } from "../valori";
import parti from "../../_parti/parti.module.css";
import stili from "../cassa.module.css";

export const PARTI_CASSA = [
  { etichetta: "Movimenti", href: "/cassa" },
  { etichetta: "Salvadanai", href: "/cassa/salvadanai" },
  { etichetta: "Quadratura", href: "/cassa/quadratura" },
  { etichetta: "Estratti conto", href: "/cassa/estratti" },
] as const;

/** Le parti della cassa, in testa a ogni pagina. Il numero accanto agli estratti: le righe da abbinare. */
export function SchedeCassa({ attiva, daAbbinare }: { attiva: (typeof PARTI_CASSA)[number]["href"]; daAbbinare?: number }) {
  return (
    <Schede
      etichetta="Parti della cassa"
      attiva={attiva}
      schede={PARTI_CASSA.map((p) => (p.href === "/cassa/estratti" && daAbbinare ? { ...p, conteggio: daAbbinare } : { ...p }))}
    />
  );
}

/**
 * Un'operazione come in tutto il gestionale: il codice breve, che porta alla scheda, e sotto il
 * nome dell'immobile («Comune - Via civico (zona)»). `collegamento={false}` dove tutta la riga
 * porta già da un'altra parte: un link dentro un link non si può.
 */
export function NomeOperazione({ id, codice, nome, collegamento = true }: { id: string; codice: string; nome: string; collegamento?: boolean }) {
  return (
    <span className={parti.immobile}>
      {collegamento ? (
        <Link href={`/operazioni/${id}`} className={parti.immobileCodice}>
          {codice}
        </Link>
      ) : (
        <span className={parti.immobileCodice}>{codice}</span>
      )}
      <span className={parti.immobileNome}>{nome}</span>
    </span>
  );
}

/** Un salvadanaio in una riga: per un'operazione codice e nome, per gli altri il nome. */
export function NomeSalvadanaio({ s, collegamento = true }: { s: SalvadanaioBreve; collegamento?: boolean }) {
  if (s.tipo === "operazione" && s.codice && s.operazioneId) {
    return <NomeOperazione id={s.operazioneId} codice={s.codice} nome={s.operazioneNome ?? s.nome} collegamento={collegamento} />;
  }
  return <span>{s.nome}</span>;
}

/** Da dove a dove: per uno spostamento i due salvadanai, per gli altri movimenti uno. */
export function SalvadanaiMovimento({ salvadanaio, arrivo, collegamento = true }: { salvadanaio: SalvadanaioBreve; arrivo: SalvadanaioBreve | null; collegamento?: boolean }) {
  if (!arrivo) return <NomeSalvadanaio s={salvadanaio} collegamento={collegamento} />;
  return (
    <span className={stili.freccia}>
      <NomeSalvadanaio s={salvadanaio} collegamento={collegamento} />
      <span aria-hidden="true">→</span>
      <span className="solo-lettori">verso</span>
      <NomeSalvadanaio s={arrivo} collegamento={collegamento} />
    </span>
  );
}

export function EtichettaTipo({ tipo }: { tipo: TipoMovimento }) {
  return <EtichettaStato tono={TONI_TIPI[tipo]}>{NOMI_TIPI[tipo]}</EtichettaStato>;
}

/** Come è stato pagato, se non dal conto: di tasca (un prestito all'operazione) o non ancora. */
export function EtichettePagamento({ fuoriBanca, previsto, tipo }: { fuoriBanca: boolean; previsto: boolean; tipo: TipoMovimento }) {
  if (previsto) return <EtichettaStato tono="spento">{tipo === "incasso" ? "Da incassare" : "Da pagare"}</EtichettaStato>;
  if (fuoriBanca) return <EtichettaStato tono="attenzione">{tipo === "incasso" ? "In contanti" : "Di tasca"}</EtichettaStato>;
  return null;
}

/**
 * Che cosa fa il movimento alla banca, come lo calcola il motore: + entra, − esce. Uno spostamento,
 * una spesa di tasca o un previsto non toccano la banca: lo si dice a parole, non con uno zero.
 * Null = il motore non lo conta (dati sbagliati): «—».
 */
export function EffettoBanca({ effetto, fuoriBanca, previsto }: { effetto: number | null; fuoriBanca: boolean; previsto: boolean }) {
  if (effetto === null) return <Assente />;
  if (effetto !== 0) return <Importo valore={effetto} segno tono={effetto > 0 ? "positivo" : "negativo"} conSegno={false} />;
  const testo = previsto ? "Non ancora" : fuoriBanca ? "Fuori banca" : "Non cambia";
  return <span className="piccolo grigio">{testo}</span>;
}
