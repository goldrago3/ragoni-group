// Le persone della modalità dimostrativa: una per ruolo (due investitori, per vedere che
// nessuno vede i dati dell'altro), con nomi palesemente finti e indirizzi nel dominio
// riservato `.test`, che non può esistere.
//
// La password è una sola e la pagina di accesso dimostrativa la mostra, insieme al codice a
// tempo del momento: non sono segreti, perché la modalità dimostrativa non può girare in
// produzione (next.config.ts ferma il build, ambiente.ts e proxy.ts la spengono). I segreti
// TOTP si ricavano dal nome della persona, così le prove nel browser calcolano i codici.
import { createHash } from "node:crypto";
import { base32 } from "../auth/totp";

export const PASSWORD_DEMO = "Prova-Gestionale-2026";

export type RuoloDemo = "amministratore" | "socio" | "collaboratore" | "investitore" | "cliente";

export interface UtenteDemo {
  chiave: string;
  id: string;
  email: string;
  nome: string;
  ruolo: RuoloDemo;
  /** Cosa fa nella dimostrazione: compare nella pagina di accesso dimostrativa. */
  descrizione: string;
  lingua: "it" | "en";
  /** Segreto TOTP già attivo; null = la seconda verifica si attiva al primo accesso. */
  totp: string | null;
  /** La sua scheda in rubrica. */
  contattoId: string;
  categorie: string[];
  /** La scheda in rubrica, se non è la persona stessa (per l'impresa: la società). */
  contatto?: { tipo: "persona" | "societa"; nome: string };
}

function segretoDemo(chiave: string): string {
  return base32(createHash("sha1").update(`ragoni-gestionale-demo:${chiave}`).digest());
}

function utente(
  numero: number,
  chiave: string,
  dati: Omit<UtenteDemo, "chiave" | "id" | "contattoId" | "totp"> & { mfa: boolean },
): UtenteDemo {
  const coda = String(numero).padStart(12, "0");
  const { mfa, ...resto } = dati;
  return {
    ...resto,
    chiave,
    id: `d0000000-0000-4000-8000-${coda}`,
    contattoId: `d1000000-0000-4000-8000-${coda}`,
    totp: mfa ? segretoDemo(chiave) : null,
  };
}

export const UTENTI_DEMO = {
  amministratore: utente(1, "amministratore", {
    email: "amministratore@esempio.test",
    nome: "Aldo Esempio",
    ruolo: "amministratore",
    descrizione: "Amministratore: vede e modifica tutto, scrive le Note mie, cambia i parametri.",
    lingua: "it",
    mfa: true,
    categorie: ["socio"],
  }),
  socia: utente(2, "socia", {
    email: "socia@esempio.test",
    nome: "Sara Esempio",
    ruolo: "socio",
    descrizione: "Socia: lavora su tutti i moduli, senza i parametri e le Note mie.",
    lingua: "it",
    mfa: true,
    categorie: ["socio"],
  }),
  nuovo: utente(3, "nuovo", {
    email: "nuovo.socio@esempio.test",
    nome: "Nico Nuovo Esempio",
    ruolo: "socio",
    descrizione: "Socio appena invitato: al primo accesso deve attivare la seconda verifica.",
    lingua: "it",
    mfa: false,
    categorie: ["socio"],
  }),
  tecnico: utente(4, "tecnico", {
    email: "tecnico@esempio.test",
    nome: "Tito Tecnico Finto",
    ruolo: "collaboratore",
    descrizione: "Tecnico: vede solo i cantieri a cui è assegnato, scrive il diario e carica foto.",
    lingua: "it",
    mfa: false,
    categorie: ["tecnico"],
  }),
  direttore: utente(5, "direttore", {
    email: "direzione.lavori@esempio.test",
    nome: "Dora Direttrice Finta",
    ruolo: "collaboratore",
    descrizione: "Direttrice lavori: approva o respinge i SAL dei suoi cantieri.",
    lingua: "it",
    mfa: false,
    categorie: ["tecnico"],
  }),
  impresa: utente(6, "impresa", {
    email: "impresa@esempio.test",
    nome: "Ugo Impresa Finta",
    ruolo: "collaboratore",
    descrizione: "Impresa: presenta i SAL e vede solo i suoi preventivi e pagamenti.",
    lingua: "it",
    mfa: false,
    categorie: ["impresa"],
    contatto: { tipo: "societa", nome: "Edilizia Esempio Srl" },
  }),
  investitore: utente(7, "investitore", {
    email: "investitore@esempio.test",
    nome: "Ivo Investitore Esempio",
    ruolo: "investitore",
    descrizione: "Investitore: nell'area riservata vede solo le sue posizioni.",
    lingua: "it",
    mfa: false,
    categorie: ["investitore"],
  }),
  investitrice: utente(8, "investitrice", {
    email: "investor@esempio.test",
    nome: "Ingrid Investor Example",
    ruolo: "investitore",
    descrizione: "Investitrice straniera: l'area riservata in inglese, con le sue sole posizioni.",
    lingua: "en",
    mfa: true,
    categorie: ["investitore"],
  }),
  cliente: utente(9, "cliente", {
    email: "client@esempio.test",
    nome: "Chloe Client Example",
    ruolo: "cliente",
    descrizione: "Cliente di Ragoni Renovation: vede solo il suo progetto, in inglese.",
    lingua: "en",
    mfa: false,
    categorie: ["cliente"],
  }),
} as const satisfies Record<string, UtenteDemo>;

export type ChiaveDemo = keyof typeof UTENTI_DEMO;

export const ELENCO_UTENTI_DEMO: readonly UtenteDemo[] = Object.values(UTENTI_DEMO);
