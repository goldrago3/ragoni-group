// Correggere una fattura: le emesse finché sono in bozza o dopo uno scarto dello SDI (si corregge
// e si rimanda, con lo stesso numero); le ricevute finché non sono pagate. Una fattura già emessa
// e partita non si tocca più: si corregge con una nota di credito.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { scelteFattura, schedaFattura } from "@/server/moduli/fatture";
import { Avviso, IntestazionePagina, Pulsante, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { scelteModulo, valoriDaScheda } from "../../_lib/scelte";
import { ModuloFattura } from "../../ModuloFattura";
import { PERCORSO_FATTURE } from "../../tipi";
import stili from "../../fatture.module.css";

export const metadata: Metadata = { title: "Modifica fattura" };

export default async function PaginaModificaFattura({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const [{ id }, parametri] = await Promise.all([params, searchParams]);
  const f = await schedaFattura(utente, id);
  if (!f) notFound();

  const scheda = `${PERCORSO_FATTURE}/${f.id}`;
  const titolo = f.stato === "bozza" ? "Modifica la bozza" : `Modifica la fattura ${f.numero}`;
  const briciole = [{ etichetta: "Documenti" }, { etichetta: "Fatture", href: PERCORSO_FATTURE }, { etichetta: f.stato === "bozza" ? "Bozza" : f.numero, href: scheda }];
  const modificabile = f.direzione === "attiva" ? f.stato === "bozza" || f.stato === "scartata" : f.stato === "bozza" || f.stato === "ricevuta";

  if (!modificabile) {
    return (
      <>
        <IntestazionePagina titolo={titolo} briciole={briciole} />
        <div className={stili.pagina}>
          <Avviso
            tipo="attenzione"
            titolo="Questa fattura non si modifica più"
            azioni={
              <Pulsante href={scheda} variante="secondario">
                Torna alla fattura
              </Pulsante>
            }
          >
            {f.direzione === "attiva"
              ? "È già emessa: per correggerla si emette una nota di credito. Se non è ancora partita ed è l'ultima della serie, dalla scheda si può riportare in bozza."
              : "È pagata o annullata. Se il pagamento è segnato per errore, toglilo dalla scheda e poi correggila."}
          </Avviso>
        </div>
      </>
    );
  }

  const scelte = scelteModulo(await scelteFattura(utente));
  // Un cliente archiviato non è tra le scelte: resta quello della fattura, senza doverlo riscegliere.
  if (!scelte.controparti.some((k) => k.id === f.controparte.id)) {
    const k = f.controparte;
    scelte.controparti.unshift({ id: k.id, nome: k.nome, tipo: k.tipo, partitaIva: k.partita_iva, codiceDestinatario: k.codice_destinatario, pec: k.pec });
  }
  return (
    <>
      <IntestazionePagina
        titolo={titolo}
        briciole={briciole}
        sottotitolo={
          f.stato === "scartata" ? "Correggi quello che lo SDI ha segnalato, poi inviala di nuovo: numero, società e data restano gli stessi." : undefined
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {f.stato === "scartata" && f.sdi_messaggio ? (
          <Avviso tipo="errore" titolo="Che cosa ha detto lo SDI">
            <span className={stili.preformattato}>{f.sdi_messaggio}</span>
          </Avviso>
        ) : null}
        <ModuloFattura
          valori={valoriDaScheda(f)}
          scelte={scelte}
          numeroAttuale={f.numero}
          annulla={scheda}
          scartata={f.direzione === "attiva" && f.stato === "scartata"}
        />
      </div>
    </>
  );
}
