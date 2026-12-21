// Importa: dai fogli di oggi (Google Sheets, Excel, CSV) al gestionale, con un preset per foglio
// e la prova senza scrivere prima dell'importazione vera.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { IntestazionePagina, parametroTra, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { PRESET, PRESET_IMPORT } from "./_lib/preset";
import { ModuloImportaFoglio } from "./ModuloImportaFoglio";
import stili from "./importa.module.css";

export const metadata: Metadata = { title: "Importa" };

export default async function PaginaImporta({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const preset = parametroTra(parametri, "preset", PRESET, "pipeline");
  return (
    <>
      <IntestazionePagina
        titolo="Importa"
        sottotitolo="Dai fogli di oggi al gestionale. Prima una prova che non salva niente, poi l'importazione: gli immobili già presenti (stesso link o stesso indirizzo) si saltano."
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <details>
          <summary>Che cosa si importa e come</summary>
          <ul className="prosa">
            {PRESET.map((p) => (
              <li key={p}>
                <strong>{PRESET_IMPORT[p].nome}.</strong> {PRESET_IMPORT[p].descrizione}
              </li>
            ))}
            <li>Le colonne si riconoscono dal nome della riga delle intestazioni; il titolo e le istruzioni sopra si saltano.</li>
            <li>«Comune - Via e civico (zona)» nella colonna Immobile diventa l&apos;indirizzo; l&apos;agenzia diventa il contatto in rubrica, senza doppioni.</li>
            <li>Semaforo, Perché e Note AI finiscono in una nota della scheda, firmata «Importazione dal foglio».</li>
            <li>
              Le Note mie entrano solo se importi tu come amministratore{utente.eAdmin ? "" : ": con il tuo accesso restano fuori, e l'esito lo dice"}.
            </li>
            <li>Un valore che non si capisce (un prezzo «da trattare», uno stato sconosciuto) non si inventa: si lascia vuoto con un avviso.</li>
          </ul>
        </details>
        <ModuloImportaFoglio presetIniziale={preset} />
      </div>
    </>
  );
}
