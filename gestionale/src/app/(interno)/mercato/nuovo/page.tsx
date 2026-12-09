// Nuovo annuncio: un immobile del mercato libero entra in Pipeline. I doppioni si controllano
// per link e per indirizzo, come fa lo strumento MCP aggiungi_annuncio: se c'è già, si apre la
// sua scheda invece di crearne un altro.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { contattiPerAnnuncio, opzioniPipeline } from "@/server/moduli/mercato";
import { IntestazionePagina } from "@/ui";
import { ModuloNuovoAnnuncio } from "./ModuloNuovoAnnuncio";

export const metadata: Metadata = { title: "Nuovo annuncio" };

export default async function PaginaNuovoAnnuncio() {
  const utente = await richiediInterno();
  const [contatti, opzioni] = await Promise.all([contattiPerAnnuncio(utente), opzioniPipeline(utente)]);
  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Mercato libero" }, { etichetta: "Pipeline", href: "/mercato" }]}
        titolo="Nuovo annuncio"
        sottotitolo="Basta il comune: link, prezzo e contatto si possono aggiungere dopo dalla scheda."
      />
      <ModuloNuovoAnnuncio
        contatti={contatti.map((c) => ({ valore: c.id, etichetta: c.azienda ? `${c.nome} (${c.azienda})` : c.nome }))}
        comuni={opzioni.comuni}
        zone={opzioni.zone}
        eAdmin={utente.eAdmin}
      />
    </>
  );
}
