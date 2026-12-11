// Una fattura nuova: prima si sceglie se la emettiamo noi (si scrive in bozza, poi si emette e si
// invia allo SDI) o se l'abbiamo ricevuta da un fornitore (si registra com'è, con la scadenza).
// La scelta resta nell'indirizzo (?direzione=attiva|passiva), come cliente, operazione e cantiere
// quando si arriva da una scheda (?controparte=, ?operazione=, ?cantiere=).
import type { Metadata } from "next";
import Link from "next/link";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { scelteFattura } from "@/server/moduli/fatture";
import { Avviso, IntestazionePagina, parametro, parametroTra, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { scelteModulo, valoriNuovi } from "../_lib/scelte";
import { ModuloFattura } from "../ModuloFattura";
import { DIREZIONI, PERCORSO_FATTURE, SOCIETA } from "../tipi";
import stili from "../fatture.module.css";

export const metadata: Metadata = { title: "Nuova fattura" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PaginaNuovaFattura({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const direzione = parametroTra(parametri, "direzione", DIREZIONI);
  const briciole = [{ etichetta: "Documenti" }, { etichetta: "Fatture", href: PERCORSO_FATTURE }];

  if (!direzione) {
    // Le altre scelte arrivate dall'indirizzo restano anche dopo aver scelto il verso.
    const resto = new URLSearchParams();
    for (const nome of ["controparte", "operazione", "cantiere", "societa"]) {
      const valore = parametro(parametri, nome);
      if (valore) resto.set(nome, valore);
    }
    const verso = (d: string) => `/fatture/nuova?${new URLSearchParams([["direzione", d], ...resto.entries()]).toString()}`;
    return (
      <>
        <IntestazionePagina titolo="Nuova fattura" briciole={briciole} sottotitolo="Una fattura che emettiamo noi, o una che abbiamo ricevuto?" />
        <ul className={stili.versi}>
          <li>
            <Link href={verso("attiva")} className={stili.verso}>
              <span className={stili.versoTitolo}>Emetti una fattura</span>
              <span className={stili.sotto}>A un cliente. Si scrive in bozza, si controlla, si emette con il numero della serie e si invia allo SDI.</span>
            </Link>
          </li>
          <li>
            <Link href={verso("passiva")} className={stili.verso}>
              <span className={stili.versoTitolo}>Registra una fattura ricevuta</span>
              <span className={stili.sotto}>Da un fornitore. Numero, data, righe e IVA come li ha scritti lui, con la scadenza del pagamento.</span>
            </Link>
          </li>
        </ul>
      </>
    );
  }

  const scelte = await scelteFattura(utente);
  const daIndirizzo = (nome: string) => {
    const valore = parametro(parametri, nome);
    return valore && UUID.test(valore) ? valore.toLowerCase() : undefined;
  };
  const valori = valoriNuovi(direzione, dataIso(adesso()), {
    societa: parametroTra(parametri, "societa", SOCIETA),
    controparte: daIndirizzo("controparte"),
    operazione: daIndirizzo("operazione"),
    cantiere: daIndirizzo("cantiere"),
  });
  const esempio = scelte.societa.some((s) => s.esempio);

  return (
    <>
      <IntestazionePagina
        titolo={direzione === "attiva" ? "Nuova fattura da emettere" : "Registra una fattura ricevuta"}
        briciole={briciole}
        sottotitolo={
          direzione === "attiva"
            ? "Si salva in bozza: la puoi correggere finché non la emetti."
            : "Scrivila come l'ha scritta il fornitore: numero, data, righe, IVA e ritenuta."
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {direzione === "attiva" && esempio ? (
          <Avviso tipo="attenzione" titolo="I dati delle società sono di esempio">
            Denominazione, partita IVA e IBAN nei parametri sono ancora finti: le bozze si scrivono e si controllano, ma per inviare fatture vere
            l&apos;amministratore li sostituisce in Impostazioni, Parametri.
          </Avviso>
        ) : null}
        {scelte.controparti.length === 0 ? (
          <Avviso tipo="attenzione" titolo="La rubrica è vuota">
            Prima aggiungi {direzione === "attiva" ? "il cliente" : "il fornitore"} in <Link href="/rubrica/nuovo">Rubrica</Link>.
          </Avviso>
        ) : null}
        <ModuloFattura valori={valori} scelte={scelteModulo(scelte)} annulla={PERCORSO_FATTURE} />
      </div>
    </>
  );
}
