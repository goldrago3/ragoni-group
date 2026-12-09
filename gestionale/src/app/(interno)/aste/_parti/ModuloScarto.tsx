"use client";
// La conferma dello scarto con il motivo: il lotto resta nel censimento, fuori da vivi e
// watchlist, e il motivo evita di ristudiarlo tra sei mesi. Si rimette tra i nuovi in un tocco.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, Pulsante } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { scartaLottoAzione } from "../azioni";
import { NOMI_CAMPI_SCARTO } from "../tipi";
import stili from "../aste.module.css";

export function ModuloScarto({ lottoId, torna }: { lottoId: string; torna: string }) {
  const [stato, invia, inAttesa] = useActionState(scartaLottoAzione, STATO_VUOTO);
  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="lotto" value={lottoId} />
      <input type="hidden" name="torna" value={torna} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_SCARTO} />
      <AreaTesto
        id={idCampo("motivo")}
        nome="motivo"
        etichetta="Perché lo scartiamo"
        righe={3}
        defaultValue={stato.valori?.motivo ?? ""}
        errore={errore(stato.errori, "motivo")}
        maxLength={300}
        aiuto="Per esempio: occupato con contratto opponibile, abuso non sanabile, zona che non vendiamo."
      />
      <BarraAzioni>
        <Pulsante href={torna} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" variante="pericolo" disabled={inAttesa}>
          {inAttesa ? "Scarto…" : "Scarta il lotto"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}

function errore(errori: Readonly<Record<string, string>> | undefined, nome: string): string | undefined {
  return errori?.[nome];
}
