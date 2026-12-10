// Pezzi piccoli della rubrica, uguali in elenco e scheda: email e siti come collegamenti,
// WhatsApp solo quando il numero lo permette, le categorie in parole e il «codice · nome» di un
// immobile, di un'operazione o di un cantiere. Niente dati qui: solo come si mostrano.
import Link from "next/link";
import { Assente, classi } from "@/ui";
import { collegamentoEmail, collegamentoWeb, collegamentoWhatsApp, nomiCategorie, sitoDaLeggere } from "../valori";
import comuni from "../../_parti/parti.module.css";
import stili from "../rubrica.module.css";

/** L'email come collegamento mailto: (si scrive con un tocco); il testo se non sembra un'email. */
export function EmailCollegata({ indirizzo, className }: { indirizzo: string | null; className?: string }) {
  if (!indirizzo) return <Assente />;
  const href = collegamentoEmail(indirizzo);
  if (!href) return <span className={className}>{indirizzo}</span>;
  return (
    <a href={href} className={classi(stili.collegamento, className)}>
      {indirizzo}
    </a>
  );
}

/** Sito o profilo: si apre in un'altra finestra, solo http e https. */
export function IndirizzoWeb({ indirizzo, className }: { indirizzo: string | null; className?: string }) {
  if (!indirizzo) return <Assente />;
  const href = collegamentoWeb(indirizzo);
  if (!href) return <span className={className}>{indirizzo}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={classi(stili.collegamento, className)}>
      {sitoDaLeggere(indirizzo)}
      <span className="solo-lettori"> (si apre in un&apos;altra finestra)</span>
    </a>
  );
}

/** «WhatsApp» solo per un cellulare o un numero internazionale valido; niente se non si può. */
export function WhatsApp({ numero, className }: { numero: string | null; className?: string }) {
  const href = collegamentoWhatsApp(numero);
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={classi(stili.collegamento, className)}>
      WhatsApp
      <span className="solo-lettori"> (si apre in un&apos;altra finestra)</span>
    </a>
  );
}

/** Le categorie in parole, nell'ordine della rubrica: «Agente immobiliare, Venditore privato». */
export function NomiCategorie({ categorie }: { categorie: readonly string[] }) {
  const testo = nomiCategorie(categorie);
  return testo ? <span className={stili.etichette}>{testo}</span> : <Assente />;
}

/**
 * «ML-031 · Città Esempio - Via delle Prove 1 (Centro)»: il codice porta alla scheda.
 * `collegamento={false}` dentro una riga che porta già lì: un link dentro un link non si può.
 */
export function Riferimento({ href, codice, nome, collegamento = true }: { href: string | null; codice: string | null; nome: string | null; collegamento?: boolean }) {
  if (!codice) {
    // Una persona (il cliente segnalato da un partner): il nome stesso porta alla sua scheda.
    if (!nome) return <Assente />;
    return collegamento && href ? <Link href={href}>{nome}</Link> : <span>{nome}</span>;
  }
  return (
    <span className={comuni.immobile}>
      {collegamento && href ? (
        <Link href={href} className={comuni.immobileCodice}>
          {codice}
        </Link>
      ) : (
        <span className={comuni.immobileCodice}>{codice}</span>
      )}
      {nome ? <span className={comuni.immobileNome}>{nome}</span> : null}
    </span>
  );
}
