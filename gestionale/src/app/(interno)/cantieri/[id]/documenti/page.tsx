// I documenti del cantiere: preventivi firmati, SAL, contratti, permessi, foto del diario. Si
// aprono con link firmati di breve durata e chi li apre finisce nel registro attività. Caricano
// gli interni e la squadra del cantiere (i documenti della squadra restano visibili ai
// collaboratori); solo gli interni decidono che cosa vede il cliente.
import type { Metadata } from "next";
import { richiediUtente } from "@/server/contesto";
import type { Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { SezioneDocumenti } from "../../../_parti/documenti/SezioneDocumenti";
import { indirizzoCantiere } from "../../_lib/nomi";
import { apriCantiere, RUOLI_CANTIERI } from "../../_parti/accesso";
import { TestaCantiere } from "../../_parti/TestaCantiere";
import stili from "../../cantieri.module.css";

export const metadata: Metadata = { title: "Documenti del cantiere" };

export default async function PaginaDocumentiCantiere({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const { id } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const c = aperto.cantiere;

  return (
    <>
      <TestaCantiere aperto={aperto} attiva="documenti" />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <SezioneDocumenti
          utente={utente}
          legame={{ cantiereId: c.id }}
          percorso={indirizzoCantiere(c.id, "documenti")}
          titolo="Documenti del cantiere"
          tipoPredefinito="sal"
          visibilita={{ cliente: true }}
        />
      </div>
    </>
  );
}
