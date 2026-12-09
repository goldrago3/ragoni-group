// Aiuti delle prove nel browser: entrare come una delle persone finte della modalità
// dimostrativa, con la password e (se ce l'ha) il codice a tempo calcolato dal suo segreto.
import { expect, type Locator, type Page } from "@playwright/test";
import { codiceAttuale, passoAttuale } from "../src/server/auth/totp";
import { PASSWORD_DEMO, UTENTI_DEMO, type ChiaveDemo } from "../src/server/demo/utenti";

export { PASSWORD_DEMO, UTENTI_DEMO, type ChiaveDemo };

// Un codice vale una volta sola (il server ricorda l'ultimo passo usato): se la stessa persona
// rientra nei 30 secondi, si aspetta il codice successivo.
const ultimoPasso = new Map<string, number>();

export async function codiceNuovo(segreto: string, chiave: string): Promise<string> {
  while (passoAttuale() <= (ultimoPasso.get(chiave) ?? -1)) {
    await new Promise((fine) => setTimeout(fine, 1000));
  }
  ultimoPasso.set(chiave, passoAttuale());
  return codiceAttuale(segreto);
}

export async function scriviCredenziali(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entra", exact: true }).click();
}

/**
 * Il messaggio d'errore della pagina: l'avviso dentro <main>. Fuori c'è anche l'annunciatore
 * dei cambi di pagina di Next, che ha anch'esso il ruolo «alert».
 */
export function messaggio(page: Page): Locator {
  return page.getByRole("main").getByRole("alert");
}

/** Entra come la persona indicata; `da` è la pagina dove si vuole arrivare. */
export async function entra(page: Page, chi: ChiaveDemo, da?: string): Promise<void> {
  const persona = UTENTI_DEMO[chi];
  await page.goto(da ? `/accesso?da=${encodeURIComponent(da)}` : "/accesso");
  await scriviCredenziali(page, persona.email, PASSWORD_DEMO);
  if (persona.totp) {
    await expect(page.getByRole("heading", { name: "Seconda verifica" })).toBeVisible();
    await page.getByLabel("Codice di 6 cifre").fill(await codiceNuovo(persona.totp, chi));
    await page.getByRole("button", { name: "Conferma" }).click();
  }
  await expect(page).not.toHaveURL(/\/accesso(\/|\?|$)/);
}

/**
 * Ogni file di prove si presenta con un indirizzo IP suo (il server lo legge da x-real-ip, che
 * su Vercel scrive Vercel): così il limite di tentativi per IP vale per file, come per persone
 * diverse su reti diverse.
 */
export function ipDiProva(numero: number): { extraHTTPHeaders: Record<string, string> } {
  return { extraHTTPHeaders: { "x-real-ip": `198.51.100.${numero}` } };
}
