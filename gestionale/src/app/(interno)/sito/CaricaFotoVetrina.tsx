"use client";
// Il caricamento delle foto della vetrina: si scelgono (anche più insieme, dal telefono anche con
// la fotocamera), il browser le riduce a 2400 px in JPEG senza i dati dello scatto e le manda una
// alla volta. Alla fine la pagina si ricarica e le foto compaiono in elenco.
import { useRouter } from "next/navigation";
import { useState, useTransition, type ChangeEvent } from "react";
import { Avviso, CaricaFile, Selezione } from "@/ui";
import { riduci } from "../sopralluogo/_lib/browser";
import { caricaFotoVetrinaAzione } from "./azioni-foto";
import { NOMI_MOMENTI } from "./valori";
import stili from "./sito.module.css";

const MOMENTI_OPZIONI = (Object.keys(NOMI_MOMENTI) as (keyof typeof NOMI_MOMENTI)[]).map((valore) => ({ valore, etichetta: NOMI_MOMENTI[valore] }));

export function CaricaFotoVetrina({ tabella, scheda }: { tabella: "immobili" | "progetti"; scheda: string }) {
  const router = useRouter();
  const [giro, setGiro] = useState(0);
  const [stato, setStato] = useState<string | null>(null);
  const [errori, setErrori] = useState<string[]>([]);
  const [inCorso, avvia] = useTransition();

  function scelte(evento: ChangeEvent<HTMLFormElement>) {
    const campo: unknown = evento.target;
    if (!(campo instanceof HTMLInputElement) || campo.type !== "file") return;
    const file = Array.from(campo.files ?? []);
    const momento = new FormData(evento.currentTarget).get("momento");
    campo.value = "";
    if (file.length === 0) return;
    setErrori([]);
    avvia(async () => {
      const sbagliate: string[] = [];
      for (const [i, originale] of file.entries()) {
        setStato(`Carico la foto ${i + 1} di ${file.length}…`);
        const foto = await riduci(originale);
        const dati = new FormData();
        dati.set("tabella", tabella);
        dati.set("scheda", scheda);
        if (typeof momento === "string") dati.set("momento", momento);
        dati.set("foto", foto);
        try {
          const esito = await caricaFotoVetrinaAzione(dati);
          if (!esito.ok) sbagliate.push(`${originale.name}: ${esito.errore}`);
        } catch {
          sbagliate.push(`${originale.name}: non è arrivata, controlla la connessione e riprova.`);
        }
      }
      const caricate = file.length - sbagliate.length;
      setStato(caricate > 0 ? (caricate === 1 ? "Una foto caricata." : `${caricate} foto caricate.`) : null);
      setErrori(sbagliate);
      setGiro((prima) => prima + 1);
      router.refresh();
    });
  }

  return (
    <form className={stili.caricaFoto} onChange={scelte} onSubmit={(evento) => evento.preventDefault()}>
      {tabella === "progetti" ? <Selezione nome="momento" etichetta="Le foto che scegli sono" opzioni={MOMENTI_OPZIONI} defaultValue="galleria" larghezza="meta" /> : null}
      <CaricaFile
        key={`foto-${giro}`}
        nome="foto"
        etichetta="Aggiungi foto"
        accetta="image/jpeg,image/png,image/webp,image/heic"
        multiplo
        disabilitato={inCorso}
        aiuto="JPEG, PNG o WebP. Il browser le riduce prima di mandarle: vanno bene anche quelle del telefono."
      />
      <noscript>
        <p>Le foto partono con JavaScript: attivalo nel browser e ricarica la pagina.</p>
      </noscript>
      {stato ? (
        <p className={stili.statoFoto} role="status">
          {stato}
        </p>
      ) : null}
      {errori.length > 0 ? (
        <Avviso tipo="errore" variante="striscia" titolo={errori.length === 1 ? "Una foto non è stata caricata" : `${errori.length} foto non sono state caricate`}>
          <ul className={stili.erroriFoto}>
            {errori.map((errore) => (
              <li key={errore}>{errore}</li>
            ))}
          </ul>
        </Avviso>
      ) : null}
    </form>
  );
}
