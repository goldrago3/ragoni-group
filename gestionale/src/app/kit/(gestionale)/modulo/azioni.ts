"use server";
// Azione del modulo modello: controlla i campi come farebbe il modulo vero e, se è tutto a posto,
// torna all'elenco con il messaggio «Immobile salvato». Nel campionario non scrive niente.
import { redirect } from "next/navigation";
import { leggiNumero } from "@/lib/formato";
import { kitAttivo } from "../../guardia";
import { CAMPI, STATO_INIZIALE, type CampoImmobile, type StatoModulo } from "./tipi";

export async function salvaImmobile(_prima: StatoModulo, dati: FormData): Promise<StatoModulo> {
  if (!kitAttivo()) return STATO_INIZIALE;

  const valori = Object.fromEntries(CAMPI.map((nome) => [nome, String(dati.get(nome) ?? "").trim()])) as Record<CampoImmobile, string>;
  const errori: StatoModulo["errori"] = {};

  if (!valori.indirizzo) errori.indirizzo = "Scrivi via e numero civico, come nell'annuncio.";
  if (!valori.zona) errori.zona = "Scegli la zona: serve per i comparabili.";
  if (!valori.tipologia) errori.tipologia = "Scegli la tipologia.";
  const superficie = leggiNumero(valori.superficie);
  if (superficie === null || superficie <= 0) errori.superficie = "Scrivi la superficie in metri quadri, per esempio 85.";
  const prezzo = leggiNumero(valori.prezzo);
  if (prezzo === null || prezzo <= 0) errori.prezzo = "Scrivi il prezzo richiesto in euro, per esempio 185.000.";
  if (valori.rivendita && leggiNumero(valori.rivendita) === null) errori.rivendita = "Scrivi un importo in euro, per esempio 260.000.";
  if (valori.anno && !/^(1[89]|20)\d{2}$/.test(valori.anno)) errori.anno = "Scrivi l'anno con quattro cifre, per esempio 1962.";
  if (valori.link && !/^https?:\/\/\S+$/.test(valori.link)) errori.link = "L'indirizzo dell'annuncio deve iniziare con https://.";

  if (Object.keys(errori).length > 0) return { errori, valori };

  redirect("/kit/pipeline?esito=salvato&evidenzia=ML-031");
}
