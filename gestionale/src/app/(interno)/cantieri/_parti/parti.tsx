// Pezzi piccoli usati da più pagine del modulo: il nome del cantiere (codice che porta alla
// scheda e nome leggibile, come gli immobili), l'etichetta di uno stato, la frase sul ruolo di
// Ragoni Renovation, la squadra del cantiere con telefono ed email e i comandi con conferma.
import Link from "next/link";
import type { ReactNode } from "react";
import { Dialogo, EtichettaStato, Pulsante, type ApriDialogo, type Tono } from "@/ui";
import type { ContattoCantiere } from "@/server/moduli/cantieri";
import parti from "../../_parti/parti.module.css";
import { Telefono } from "../../_parti/Telefono";
import { TESTO_CONSULENTE } from "../_lib/nomi";
import stili from "../cantieri.module.css";

/** «RR-004 · Città Esempio - Via delle Prove 1 (Centro)»: il codice porta alla scheda del cantiere. */
export function NomeCantiere({ id, codice, nome, collegamento = true }: { id: string; codice: string; nome: string; collegamento?: boolean }) {
  return (
    <span className={parti.immobile}>
      {collegamento ? (
        <Link href={`/cantieri/${id}`} className={parti.immobileCodice}>
          {codice}
        </Link>
      ) : (
        <span className={parti.immobileCodice}>{codice}</span>
      )}
      <span className={parti.immobileNome}>{nome}</span>
    </span>
  );
}

/** L'etichetta di uno stato (SAL, preventivo, variante…) con il suo tono: parola, non solo colore. */
export function Stato({ nome }: { nome: { etichetta: string; tono: Tono } }) {
  return <EtichettaStato tono={nome.tono}>{nome.etichetta}</EtichettaStato>;
}

/** Ragoni Renovation è consulente: lo si dice dove si parla dei soldi dei lavori. */
export function Consulente() {
  return <p className={stili.consulente}>{TESTO_CONSULENTE}</p>;
}

const NOMI_RUOLI_PERSONE: Record<string, string> = {
  committente: "Committente",
  cliente: "Cliente",
  impresa: "Impresa",
  tecnico: "Tecnico",
  direttore_lavori: "Direttore dei lavori",
  impiantista: "Impiantista",
  fornitore: "Fornitore",
};

function ruoli(r: readonly string[]): string {
  // Senza ruolo: chi riceve un pagamento o esegue un'attività del cronoprogramma.
  if (r.length === 0) return "Lavora al cantiere";
  return r.map((ruolo) => NOMI_RUOLI_PERSONE[ruolo] ?? ruolo.replaceAll("_", " ")).join(", ");
}

/**
 * Le persone del cantiere (funzione contatti_cantiere: nome, ruolo, telefono, email; niente
 * note né categorie della rubrica). Dal telefono si chiama o si scrive con un tocco; gli interni
 * aprono anche la scheda in rubrica.
 */
export function Squadra({ persone, rubrica }: { persone: readonly ContattoCantiere[]; rubrica: boolean }) {
  return (
    <ul className={stili.squadra}>
      {persone.map((p) => (
        <li key={p.contatto_id} className={stili.persona}>
          <span className={stili.personaNome}>{rubrica ? <Link href={`/rubrica/${p.contatto_id}`}>{p.nome}</Link> : p.nome}</span>
          <span className={stili.personaRuoli}>{ruoli(p.ruoli)}</span>
          <span className={stili.personaContatti}>
            <Telefono numero={p.telefono} />
            {p.email ? <a href={`mailto:${p.email}`}>{p.email}</a> : null}
            {!p.telefono && !p.email ? <span className={stili.nota}>Senza telefono né email</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Un comando che toglie o cambia qualcosa che non si rimette a posto da solo: prima la conferma
 * (Dialogo), poi il modulo con i campi nascosti va all'azione. L'id distingue i moduli quando
 * ce ne sono tanti nella stessa pagina (uno per riga).
 */
export function Conferma({
  id,
  titolo,
  descrizione,
  apri,
  conferma,
  azione,
  campi,
  variante = "pericolo",
  children,
}: {
  id: string;
  titolo: string;
  descrizione?: ReactNode;
  apri: ApriDialogo;
  conferma: string;
  azione: (dati: FormData) => Promise<void>;
  campi: Readonly<Record<string, string>>;
  variante?: "pericolo" | "principale";
  children?: ReactNode;
}) {
  return (
    <Dialogo
      titolo={titolo}
      descrizione={descrizione}
      apri={apri}
      azioni={
        <Pulsante type="submit" form={id} variante={variante}>
          {conferma}
        </Pulsante>
      }
    >
      <form id={id} action={azione}>
        {Object.entries(campi).map(([nome, valore]) => (
          <input key={nome} type="hidden" name={nome} value={valore} />
        ))}
        {children}
      </form>
    </Dialogo>
  );
}
