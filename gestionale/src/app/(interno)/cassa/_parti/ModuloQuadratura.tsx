"use client";
// Il controllo di quadratura: si scrive il saldo che dice la banca e, mentre si scrive, si vede la
// differenza con la somma dei salvadanai a quella data (motore: quadratura). Il server la ricalcola
// da capo quando si registra. Il saldo finale dell'ultimo estratto conto si può usare con un tocco.
import { useActionState, useState } from "react";
import { quadratura } from "@/conti";
import { formatoData, formatoEuro, leggiNumero } from "@/lib/formato";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, CampoData, CampoImporto, GrigliaCampi, Pila, Pulsante } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { registraQuadraturaAzione } from "../azioni";
import { NOMI_CAMPI_QUADRATURA } from "../tipi";
import { testoImporto } from "../valori";
import stili from "../cassa.module.css";

export interface ModuloQuadraturaProps {
  oggi: string;
  /** La somma dei salvadanai dopo ogni giorno con movimenti (motore), dal più vecchio. */
  andamento: readonly { data: string; somma: number }[];
  /** Il saldo finale dell'ultimo estratto conto importato. */
  suggerimento: { data: string; saldo: number; estratto: string } | null;
}

/** La somma dei salvadanai alla fine del giorno dato: quella dell'ultimo giorno con movimenti fino a lì. */
function sommaAl(andamento: ModuloQuadraturaProps["andamento"], data: string): number {
  let somma = 0;
  for (const giorno of andamento) {
    if (giorno.data > data) break;
    somma = giorno.somma;
  }
  return somma;
}

export function ModuloQuadratura({ oggi, andamento, suggerimento }: ModuloQuadraturaProps) {
  const [stato, invia, inAttesa] = useActionState(registraQuadraturaAzione, STATO_VUOTO);
  const errori = stato.errori ?? {};
  const [data, setData] = useState(oggi);
  const [saldo, setSaldo] = useState("");

  const dataValida = /^\d{4}-\d{2}-\d{2}$/.test(data) && data <= oggi;
  const somma = dataValida ? sommaAl(andamento, data) : null;
  const conto = somma === null ? null : quadratura({ salvadanai: somma }, leggiNumero(saldo));

  let esito: { testo: string; dettaglio?: string; tono: "neutro" | "positivo" | "negativo" } = {
    testo: "Scrivi il saldo della banca: qui vedi subito la differenza.",
    tono: "neutro",
  };
  if (somma === null) {
    esito = { testo: "Scegli una data fino a oggi.", tono: "neutro" };
  } else if (conto && conto.differenza !== null) {
    esito = conto.quadra
      ? { testo: "La cassa quadra.", dettaglio: `Banca e salvadanai segnano ${formatoEuro(somma)}.`, tono: "positivo" }
      : {
          testo: `Differenza: ${formatoEuro(conto.differenza, { segno: true })}.`,
          dettaglio: `I salvadanai segnano ${formatoEuro(somma)} al ${formatoData(data)}. Di solito manca un movimento, o ce n'è uno di troppo.`,
          tono: "negativo",
        };
  } else {
    esito = { ...esito, dettaglio: `I salvadanai segnano ${formatoEuro(somma)} al ${formatoData(data)}.` };
  }

  return (
    <form action={invia} noValidate className={stili.modulo}>
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_QUADRATURA} />
      <Pila spazio="largo">
        {suggerimento ? (
          <p className="piccolo">
            L&apos;ultimo estratto conto ({suggerimento.estratto}) finisce il {formatoData(suggerimento.data)} con {formatoEuro(suggerimento.saldo)}.{" "}
            <Pulsante
              type="button"
              variante="filo"
              dimensione="piccolo"
              onClick={() => {
                setData(suggerimento.data <= oggi ? suggerimento.data : oggi);
                setSaldo(testoImporto(suggerimento.saldo));
              }}
            >
              Usa questo saldo
            </Pulsante>
          </p>
        ) : null}
        <GrigliaCampi>
          <CampoData
            id={idCampo("data")}
            etichetta="Data del saldo"
            nome="data"
            value={data}
            onChange={(evento) => setData(evento.currentTarget.value)}
            max={oggi}
            errore={errori.data}
            aiuto="Il giorno a cui si riferisce il saldo, a fine giornata."
            required
          />
          <CampoImporto
            id={idCampo("saldoBanca")}
            etichetta="Saldo della banca"
            nome="saldoBanca"
            larghezza="terzo"
            value={saldo}
            onChange={(evento) => setSaldo(evento.currentTarget.value)}
            errore={errori.saldoBanca}
            aiuto="Come nell'home banking. Se il conto è sotto zero, col meno davanti."
            required
          />
        </GrigliaCampi>
        <p className={stili.effetto} data-tono={esito.tono} aria-live="polite">
          <span className={stili.effettoTitolo}>{esito.testo}</span>
          {esito.dettaglio ? <span>{esito.dettaglio}</span> : null}
        </p>
        <AreaTesto
          id={idCampo("note")}
          etichetta="Note"
          nome="note"
          defaultValue={stato.valori?.note}
          errore={errori.note}
          maxLength={2000}
          righe={2}
          aiuto="Per esempio che cosa manca, se la differenza ha un motivo."
          facoltativo
        />
      </Pila>
      <BarraAzioni>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Registra il controllo"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
