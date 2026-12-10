// Il quadro economico in testa alla scheda del cantiere: budget approvato, spesa prevista
// (preventivi scelti, o computo, più varianti approvate), margine, scostamenti voce per voce e
// avanzamento economico contro avanzamento nel tempo, come nei gestionali di commessa.
// I numeri vengono da margineCantiere (_lib/quadro.ts): qui si mostrano e basta.
//
// Tre viste, per chi guarda:
// - RiquadroMargine: solo per gli interni (budget e margine sono di Ragoni e del cliente);
// - RiquadroAvanzamento: tecnico e direttore dei lavori, i lavori senza budget né margine;
// - lo stesso RiquadroAvanzamento per l'impresa, con i soli suoi contratto, SAL e pagamenti.
import {
  Assente,
  BarraAvanzamento,
  Dato,
  ElencoDati,
  GruppoKpi,
  Importo,
  Kpi,
  Percentuale,
  Riquadro,
  Tabella,
  type Colonna,
  type Tono,
} from "@/ui";
import { formatoPercentuale } from "@/lib/formato";
import type { VoceComputo } from "@/server/moduli/cantieri";
import type { Margine, ScostamentoVoce } from "../_lib/margine";
import { TESTO_CONSULENTE } from "../_lib/nomi";
import stili from "../cantieri.module.css";

/** «1 voce senza prezzo», «3 voci senza prezzo». */
function senzaPrezzo(voci: number): string {
  return voci === 1 ? "1 voce senza prezzo" : `${voci} voci senza prezzo`;
}

function tonoMargine(valore: number | null): Tono {
  if (valore === null) return "neutro";
  return valore < 0 ? "negativo" : "positivo";
}

/** Più del computo costa di più: attenzione; meno o uguale va bene. */
function tonoScostamento(valore: number | null): Tono {
  if (valore === null || valore === 0) return "neutro";
  return valore > 0 ? "attenzione" : "positivo";
}

/** Le due barre: lavori maturati (SAL approvati sulla spesa prevista) e tempo trascorso. */
function Avanzamenti({ margine, etichettaLavori }: { margine: Margine; etichettaLavori: string }) {
  const economico = margine.avanzamentoEconomico;
  const temporale = margine.avanzamentoTemporale;
  // Indietro rispetto al tempo: i lavori maturati sono meno del tempo passato.
  const indietro = margine.scarto !== null && margine.scarto < 0;
  return (
    <div className={stili.avanzamenti}>
      {economico === null ? (
        <p>
          <strong>{etichettaLavori}</strong>: <Assente />{" "}
          <span className={stili.nota}>manca la spesa prevista: scegli un preventivo, o completa i prezzi del computo.</span>
        </p>
      ) : (
        <BarraAvanzamento
          etichetta={etichettaLavori}
          valore={Math.min(1, Math.max(0, economico))}
          testo={formatoPercentuale(economico, { decimali: 0 })}
          riferimento={temporale ?? undefined}
          etichettaRiferimento={temporale === null ? undefined : `tempo trascorso: ${formatoPercentuale(temporale, { decimali: 0 })}`}
          tono={indietro ? "attenzione" : "neutro"}
          nota={
            <>
              <Importo valore={margine.salApprovati} decimali={0} /> approvati su <Importo valore={margine.spesaPrevista} decimali={0} />
              {indietro ? " · i lavori sono indietro rispetto al tempo" : null}
            </>
          }
        />
      )}
      {temporale === null ? (
        <p>
          <strong>Tempo trascorso</strong>: <Assente /> <span className={stili.nota}>mancano l&apos;inizio o la fine prevista.</span>
        </p>
      ) : (
        <BarraAvanzamento
          etichetta="Tempo trascorso"
          valore={Math.min(1, Math.max(0, temporale))}
          testo={formatoPercentuale(temporale, { decimali: 0 })}
          nota={`${margine.giorniTrascorsi ?? 0} giorni su ${margine.giorniTotali ?? 0}`}
        />
      )}
    </div>
  );
}

type RigaScostamento = ScostamentoVoce & { voce: VoceComputo | undefined };

const COLONNE_SCOSTAMENTI: Colonna<RigaScostamento>[] = [
  {
    chiave: "voce",
    titolo: "Lavorazione",
    principale: true,
    larghezza: "larga",
    cella: (r) =>
      r.voce ? (
        <span className={stili.rigaVoce}>
          <span>{r.voce.descrizione}</span>
          <span className={stili.rigaDettaglio}>{r.voce.categoria}</span>
        </span>
      ) : (
        <Assente />
      ),
  },
  { chiave: "computo", titolo: "Computo", tipo: "numero", cella: (r) => <Importo valore={r.computo} decimali={0} /> },
  { chiave: "contratto", titolo: "Contratto", tipo: "numero", cella: (r) => <Importo valore={r.contratto} decimali={0} /> },
  {
    chiave: "scostamento",
    titolo: "Scostamento",
    tipo: "numero",
    cella: (r) => <Importo valore={r.scostamento} decimali={0} segno tono={tonoScostamento(r.scostamento)} />,
  },
  { chiave: "maturato", titolo: "Maturato (SAL)", tipo: "numero", cella: (r) => <Importo valore={r.maturato} decimali={0} /> },
  {
    chiave: "avanzamento",
    titolo: "Avanzamento",
    tipo: "numero",
    cella: (r) => <Percentuale frazione={r.avanzamento} decimali={0} />,
  },
];

/** Il quadro completo, per amministratore e soci. */
export function RiquadroMargine({ margine, computo, modifica }: { margine: Margine; computo: readonly VoceComputo[]; modifica: string }) {
  const voci = new Map(computo.map((v) => [v.id, v]));
  const righe: RigaScostamento[] = margine.voci.map((s) => ({ ...s, voce: voci.get(s.computoVoceId) }));
  const conProposte = margine.margineConProposte !== null && margine.margineConProposte !== margine.margine;
  const notaSpesa =
    margine.baseSpesa === "contratto"
      ? `Preventivi scelti (${margine.preventiviScelti}) più varianti approvate`
      : margine.baseSpesa === "computo"
        ? margine.computoCompleto
          ? "Nessun preventivo scelto: computo più varianti approvate"
          : `Nessun preventivo scelto e ${senzaPrezzo(margine.vociSenzaPrezzo)} nel computo: completa i prezzi per la stima`
        : "Mancano computo e preventivi scelti";
  // Con voci senza prezzo il totale del computo è parziale: sul totale non si confronta, sulle
  // voci con il prezzo sì.
  const notaScostamento =
    margine.scostamentoPercentuale !== null ? (
      <>
        <Percentuale frazione={margine.scostamentoPercentuale} decimali={1} segno /> sul computo
      </>
    ) : margine.contratto !== null && margine.vociSenzaPrezzo > 0 ? (
      margine.scostamentoVoci === null ? (
        `${senzaPrezzo(margine.vociSenzaPrezzo)} nel computo: completa i prezzi per il confronto`
      ) : (
        <>
          {senzaPrezzo(margine.vociSenzaPrezzo)} nel computo. Sulle voci con il prezzo: <Importo valore={margine.scostamentoVoci} decimali={0} segno />
        </>
      )
    ) : (
      "Contratto meno computo"
    );

  return (
    <Riquadro titolo="Margine e scostamenti" piede={<p className={stili.consulente}>{TESTO_CONSULENTE}</p>}>
      <div className={stili.margine}>
        <GruppoKpi colonne={4} etichetta="Margine del cantiere">
          <Kpi
            etichetta="Budget lavori"
            valore={<Importo valore={margine.budget} decimali={0} />}
            nota={margine.budget === null ? "Manca: scrivilo nei dati del cantiere" : "Approvato dal cliente, IVA esclusa"}
            href={margine.budget === null ? modifica : undefined}
          />
          <Kpi etichetta="Spesa prevista" valore={<Importo valore={margine.spesaPrevista} decimali={0} />} nota={notaSpesa} />
          <Kpi
            etichetta="Margine sul budget"
            valore={<Importo valore={margine.margine} decimali={0} segno />}
            tono={tonoMargine(margine.margine)}
            giudizio={margine.margine === null ? "mancante" : margine.margine < 0 ? "sopra il budget" : "nel budget"}
            nota={
              conProposte ? (
                <>
                  Con le varianti proposte: <Importo valore={margine.margineConProposte} decimali={0} segno />
                </>
              ) : (
                "Budget meno spesa prevista"
              )
            }
          />
          <Kpi
            etichetta="Scostamento dal computo"
            valore={<Importo valore={margine.scostamentoContratto} decimali={0} segno />}
            tono={tonoScostamento(margine.scostamentoContratto)}
            nota={notaScostamento}
          />
        </GruppoKpi>

        <Avanzamenti margine={margine} etichettaLavori="Lavori maturati (SAL approvati)" />

        <ElencoDati colonne={2}>
          <Dato numero
            termine="Computo metrico"
            nota={margine.vociSenzaPrezzo > 0 ? `${senzaPrezzo(margine.vociSenzaPrezzo)} di riferimento: totale parziale` : "Stima di Ragoni"}
          >
            <Importo valore={margine.computo} decimali={0} />
          </Dato>
          <Dato numero termine="Preventivi scelti" nota={`${margine.preventiviScelti} ${margine.preventiviScelti === 1 ? "preventivo" : "preventivi"}`}>
            <Importo valore={margine.contratto} decimali={0} />
          </Dato>
          <Dato numero termine="Varianti approvate">
            <Importo valore={margine.variantiApprovate} decimali={0} segno />
          </Dato>
          <Dato numero termine="Varianti proposte" nota="Ancora da decidere">
            <Importo valore={margine.variantiProposte} decimali={0} segno />
          </Dato>
          <Dato numero termine="SAL approvati" nota="Lordi, prima delle ritenute">
            <Importo valore={margine.salApprovati} decimali={0} />
          </Dato>
          <Dato numero termine="Ritenute di garanzia">
            <Importo valore={margine.ritenute} decimali={0} />
          </Dato>
          <Dato numero termine="Pagato alle imprese" nota="Dal cliente, o da Ragoni Group nelle nostre operazioni">
            <Importo valore={margine.pagato} decimali={0} />
          </Dato>
          <Dato numero termine="Pagamenti previsti">
            <Importo valore={margine.previsto} decimali={0} />
          </Dato>
          <Dato numero termine="Residuo sui SAL approvati" nota="Netto delle ritenute, meno quanto già pagato">
            <Importo valore={margine.residuoSal} decimali={0} />
          </Dato>
        </ElencoDati>

        {righe.length > 0 ? (
          <details className={stili.dettagli}>
            <summary>Scostamenti voce per voce ({righe.length})</summary>
            <Tabella
              didascalia="Scostamenti voce per voce tra computo e contratto"
              colonne={COLONNE_SCOSTAMENTI}
              righe={righe}
              chiave={(r) => r.computoVoceId}
              suTelefono="scorri"
              densa
              totali={{
                computo: <Importo valore={margine.computo} decimali={0} />,
                contratto: <Importo valore={margine.contratto} decimali={0} />,
                scostamento: <Importo valore={margine.scostamentoVoci} decimali={0} segno />,
                maturato: <Importo valore={margine.salApprovati} decimali={0} />,
              }}
              nota={
                <>
                  {margine.vociSenzaPrezzo > 0
                    ? `${senzaPrezzo(margine.vociSenzaPrezzo)} di riferimento: i totali di computo e scostamento contano solo le voci con il prezzo. `
                    : null}
                  {margine.fuoriComputo !== 0 ? (
                    <>
                      Voci dei preventivi scelti fuori dal computo: <Importo valore={margine.fuoriComputo} decimali={0} />.
                    </>
                  ) : (
                    "Contratto: le voci dei preventivi scelti collegate alla voce del computo."
                  )}
                </>
              }
            />
          </details>
        ) : null}
      </div>
    </Riquadro>
  );
}

/**
 * L'avanzamento dei lavori per chi lavora in cantiere: contratto, varianti approvate, SAL
 * approvati, pagato e residuo. Niente budget né margine. Per l'impresa i numeri sono i suoi.
 */
export function RiquadroAvanzamento({ margine, impresa }: { margine: Margine; impresa: boolean }) {
  return (
    <Riquadro titolo={impresa ? "I tuoi lavori" : "Avanzamento dei lavori"} piede={<p className={stili.consulente}>{TESTO_CONSULENTE}</p>}>
      <div className={stili.margine}>
        <GruppoKpi colonne={4} etichetta={impresa ? "I tuoi lavori nel cantiere" : "Avanzamento dei lavori"}>
          <Kpi
            etichetta={impresa ? "Il tuo contratto" : "Lavori a contratto"}
            valore={<Importo valore={margine.spesaPrevista} decimali={0} />}
            nota={impresa ? "Preventivi scelti e varianti approvate" : "Preventivi scelti (o computo) e varianti approvate"}
          />
          <Kpi etichetta="SAL approvati" valore={<Importo valore={margine.salApprovati} decimali={0} />} nota="Lavori approvati dal direttore dei lavori" />
          <Kpi etichetta="Pagato" valore={<Importo valore={margine.pagato} decimali={0} />} nota="Pagamenti fatti dal committente" />
          <Kpi etichetta="Da pagare sui SAL" valore={<Importo valore={margine.residuoSal} decimali={0} />} nota="Netto delle ritenute di garanzia" />
        </GruppoKpi>
        <Avanzamenti margine={margine} etichettaLavori="Lavori approvati" />
      </div>
    </Riquadro>
  );
}
