// Nuova posizione: il capitale di una persona in una nostra operazione, con la formula e le sue
// condizioni. Nasce in bozza: la persona la vede solo dopo la firma (stime all'avvio).
// ?contatto=ID e ?operazione=ID arrivano già scelti (dalla vista della persona o dal rendiconto
// dell'operazione).
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { opzioniPosizione } from "@/server/moduli/investitori";
import { IntestazionePagina, Pulsante, Vuoto, parametro, type Parametri } from "@/ui";
import { ModuloPosizione } from "../ModuloPosizione";
import { categorieDaMostrare, eUuid } from "../../valori";
import stili from "../../investitori.module.css";

export const metadata: Metadata = { title: "Nuova posizione" };

export default async function PaginaNuovaPosizione({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const contatto = parametro(parametri, "contatto");
  const operazione = parametro(parametri, "operazione");
  const contattoId = eUuid(contatto) ? contatto : undefined;
  const operazioneId = eUuid(operazione) ? operazione : undefined;
  const opzioni = await opzioniPosizione(utente, { contattoId, operazioneId });

  // Solo valori che sono davvero tra le scelte: un id che non c'è non preseleziona niente.
  const iniziali: Record<string, string> = {
    contattoId: opzioni.persone.some((p) => p.id === contattoId) ? (contattoId ?? "") : "",
    operazioneId: opzioni.operazioni.some((o) => o.id === operazioneId) ? (operazioneId ?? "") : "",
  };
  const annulla = iniziali.contattoId
    ? `/investitori/${iniziali.contattoId}`
    : iniziali.operazioneId
      ? `/investitori/operazioni/${iniziali.operazioneId}`
      : "/investitori";

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Soci e investitori", href: "/investitori" }]}
        titolo="Nuova posizione"
        sottotitolo="Nasce in bozza: la persona la vede nella sua area solo dopo la firma, con le stime all'avvio."
      />
      <div className={stili.pagina}>
        {opzioni.persone.length === 0 || opzioni.operazioni.length === 0 ? (
          <Vuoto
            titolo={opzioni.persone.length === 0 ? "Nessun socio o investitore in rubrica" : "Nessuna operazione aperta"}
            azione={
              opzioni.persone.length === 0 ? (
                <Pulsante href="/rubrica" variante="secondario" icona="utente">
                  Apri la rubrica
                </Pulsante>
              ) : (
                <Pulsante href="/operazioni" variante="secondario" icona="operazioni">
                  Apri le operazioni
                </Pulsante>
              )
            }
          >
            {opzioni.persone.length === 0
              ? "Una posizione è di una persona con la categoria «socio» o «investitore»: aggiungila in rubrica e torna qui."
              : "Una posizione sta in un'operazione non chiusa né abbandonata: creala prima tra le operazioni."}
          </Vuoto>
        ) : (
          <ModuloPosizione
            persone={opzioni.persone.map((p) => {
              const categorie = categorieDaMostrare(p.categorie);
              return { valore: p.id, etichetta: categorie ? `${p.nome} (${categorie.toLowerCase()})` : p.nome };
            })}
            operazioni={opzioni.operazioni.map((o) => ({ valore: o.id, etichetta: `${o.codice} · ${o.nome}` }))}
            contratti={[]}
            iniziali={iniziali}
            annulla={annulla}
          />
        )}
      </div>
    </>
  );
}
