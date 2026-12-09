// Il conto della cessione del preliminare (calcolaCessionePreliminare): versato al preliminare,
// incasso alla cessione, utile e prezzo massimo del preliminare per l'utile minimo. Senza stato:
// lo mostrano la pagina del risultato e l'anteprima del modulo.
// Le voci facoltative lasciate vuote il motore le conta zero (e lo dice nei controlli): qui si
// mostrano mancanti, non «€ 0», perché mancante non è zero. Totali, utile e ROI sono quelli del motore.
import type { ReactNode } from "react";
import type { InputCessionePreliminare, RisultatoCessionePreliminare } from "@/conti";
import { Assente, Avviso, Dato, ElencoDati, Importo, Percentuale, Pila } from "@/ui";
import { vociCessioneVuote } from "../risultato";
import { ElencoControlli } from "./ElencoControlli";

const NON_COMPILATA = "Non compilata: nel conto vale zero.";

/** Una voce facoltativa del conto: l'importo, oppure mancante (con la nota) se non è stata scritta. */
function VoceFacoltativa({ termine, vuota, valore, nota }: { termine: string; vuota: boolean; valore: number; nota?: ReactNode }) {
  return (
    <Dato termine={termine} numero nota={vuota ? NON_COMPILATA : nota}>
      {vuota ? <Assente /> : <Importo valore={valore} decimali={0} />}
    </Dato>
  );
}

export function ContoCessione({ input, risultato }: { input: InputCessionePreliminare; risultato: RisultatoCessionePreliminare }) {
  const conto = risultato.conto;
  const vuote = vociCessioneVuote(input);
  return (
    <Pila>
      {conto ? (
        <ElencoDati colonne={2} etichetta="Conto della cessione del preliminare">
          <Dato termine="Prezzo del preliminare" numero>
            <Importo valore={input.prezzoPreliminare} decimali={0} />
          </Dato>
          <Dato termine="Caparra" numero>
            <Importo valore={conto.caparra} decimali={0} />
          </Dato>
          <VoceFacoltativa termine="Notaio e registrazione" vuota={vuote.has("notaioRegistrazione")} valore={conto.notaioRegistrazione} />
          <VoceFacoltativa termine="Agenzia al preliminare" vuota={vuote.has("agenziaPreliminare")} valore={conto.agenziaPreliminare} />
          <Dato termine="Versato al preliminare" numero totale>
            <Importo valore={conto.versatoAlPreliminare} decimali={0} />
          </Dato>
          <Dato termine="Incasso alla cessione" numero nota="Quanto paga chi subentra, meno il resto del prezzo che va al venditore.">
            <Importo valore={conto.incassoAllaCessione} decimali={0} />
          </Dato>
          <VoceFacoltativa termine="Lavori" vuota={vuote.has("lavori")} valore={conto.lavori} />
          <VoceFacoltativa termine="Provvigione sulla cessione" vuota={vuote.has("provvigioneCessione")} valore={conto.provvigione} />
          <VoceFacoltativa
            termine="Costo del denaro"
            vuota={vuote.has("costoDenaro")}
            valore={conto.costoDenaro}
            nota={
              conto.esposizione !== null ? (
                <>
                  Sul capitale esposto: <Importo valore={conto.esposizione} decimali={0} />.
                </>
              ) : undefined
            }
          />
          <Dato termine="Utile" numero totale>
            <Importo valore={conto.utile} decimali={0} />
          </Dato>
          <Dato termine="ROI della cessione" numero nota="Utile diviso versato, lavori, provvigione e costo del denaro.">
            <Percentuale frazione={conto.roi} decimali={2} />
          </Dato>
        </ElencoDati>
      ) : (
        <Avviso tipo="attenzione" titolo="Il conto della cessione non si fa ancora">
          Servono il prezzo del preliminare, la caparra e il valore della cessione, scritti come numeri.
        </Avviso>
      )}
      <ElencoDati etichetta="Prezzo massimo del preliminare">
        <Dato
          termine="Prezzo massimo del preliminare"
          numero
          nota={
            input.utileMinimo !== null && input.utileMinimo !== undefined ? (
              <>
                Il prezzo più alto che lascia almeno <Importo valore={input.utileMinimo} decimali={0} /> di utile.
              </>
            ) : (
              "Scrivi l'utile minimo che vuoi: il prezzo massimo si cerca da lì."
            )
          }
        >
          <Importo valore={risultato.prezzoMaxPreliminare} decimali={0} />
        </Dato>
      </ElencoDati>
      <ElencoControlli controlli={risultato.controlli} vuoto="Nessun controllo da segnalare sulla cessione." />
    </Pila>
  );
}
