// Il nome di un immobile come si mostra in tutto il gestionale (SVILUPPO.md, «Nomi e codici»): il
// codice breve in grassetto, che porta alla scheda, e sotto il nome leggibile. Sta qui, e non in un
// modulo, perché lo usano tutte le pagine che elencano immobili (Pipeline, Chiamate, Calcolo ROI…):
// codice e nome arrivano dalle colonne del database e nessuna pagina li ricompone a modo suo.
import Link from "next/link";
import stili from "./parti.module.css";

/**
 * «ML-031 · Città Esempio - Via delle Prove 1 (Centro)»: il codice è il collegamento alla scheda.
 * `collegamento={false}` dove tutta la riga porta già alla scheda: un link dentro un link non si può.
 */
export function NomeImmobile({ beneId, codice, nome, collegamento = true }: { beneId: string; codice: string; nome: string; collegamento?: boolean }) {
  return (
    <span className={stili.immobile}>
      {collegamento ? (
        <Link href={`/immobili/${beneId}`} className={stili.immobileCodice}>
          {codice}
        </Link>
      ) : (
        <span className={stili.immobileCodice}>{codice}</span>
      )}
      <span className={stili.immobileNome}>{nome}</span>
    </span>
  );
}
