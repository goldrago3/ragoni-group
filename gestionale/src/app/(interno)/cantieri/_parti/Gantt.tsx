// Il cronoprogramma come diagramma nel tempo: una barra per attività (inizio-fine), la parte
// fatta in nero, in rosso chiaro quelle che dovevano essere finite, una linea per oggi.
// Solo attributi SVG e classi: la CSP vieta gli attributi style. Le stesse informazioni sono
// scritte nella tabella sotto il diagramma, per chi non vede il disegno.
import { formatoData, formatoMeseBreve } from "@/lib/formato";
import { diagramma, SCALA, type AttivitaNelTempo } from "../_lib/cronoprogramma";
import stili from "../cantieri.module.css";

const ETICHETTE = 320;
const RIGA = 30;
const TESTA = 26;
const BARRA = 14;

function accorcia(testo: string, massimo = 34): string {
  return testo.length > massimo ? `${testo.slice(0, massimo - 1)}…` : testo;
}

export function Gantt({
  attivita,
  oggi,
  estremi,
}: {
  attivita: readonly (AttivitaNelTempo & { titolo: string })[];
  oggi: string;
  /** Inizio e fine del cantiere: il periodo li comprende anche se le attività stanno dentro. */
  estremi: readonly (string | null)[];
}) {
  const d = diagramma(attivita, oggi, estremi);
  if (d.inizio === null || d.fine === null) return null;
  const larghezza = ETICHETTE + SCALA + 10;
  const altezza = TESTA + attivita.length * RIGA + 6;
  const titoli = new Map(attivita.map((a) => [a.id, a.titolo]));

  return (
    <div className={stili.gantt}>
      <svg viewBox={`0 0 ${larghezza} ${altezza}`} role="img" aria-labelledby="titolo-gantt" preserveAspectRatio="xMinYMin meet">
        <title id="titolo-gantt">{`Cronoprogramma dal ${formatoData(d.inizio)} al ${formatoData(d.fine)}: ${attivita.length} attività. I dettagli sono nella tabella sotto.`}</title>
        {d.mesi.map((m) => (
          <g key={m.data}>
            <line x1={ETICHETTE + m.x} x2={ETICHETTE + m.x} y1={TESTA - 6} y2={altezza} className={stili.ganttTacca} />
            <text x={ETICHETTE + m.x + 4} y={TESTA - 10} className={stili.ganttMese}>
              {formatoMeseBreve(m.data)}
            </text>
          </g>
        ))}
        {d.barre.map((b, indice) => {
          const y = TESTA + indice * RIGA;
          const titolo = titoli.get(b.id) ?? "";
          return (
            <g key={b.id}>
              <text x={4} y={y + RIGA / 2 + 4} className={stili.ganttEtichetta}>
                {accorcia(titolo)}
              </text>
              {b.x !== null && b.larghezza !== null ? (
                <>
                  <rect
                    x={ETICHETTE + b.x}
                    y={y + (RIGA - BARRA) / 2}
                    width={Math.max(2, b.larghezza)}
                    height={BARRA}
                    className={stili.ganttBarra}
                    data-ritardo={b.inRitardo ? "" : undefined}
                  />
                  {b.fatta !== null && b.fatta > 0 ? (
                    <rect x={ETICHETTE + b.x} y={y + (RIGA - BARRA) / 2 + 4} width={Math.max(1, b.fatta)} height={BARRA - 8} className={stili.ganttFatta} />
                  ) : null}
                </>
              ) : null}
            </g>
          );
        })}
        {d.oggi !== null ? <line x1={ETICHETTE + d.oggi} x2={ETICHETTE + d.oggi} y1={TESTA - 6} y2={altezza} className={stili.ganttOggi} /> : null}
      </svg>
    </div>
  );
}
