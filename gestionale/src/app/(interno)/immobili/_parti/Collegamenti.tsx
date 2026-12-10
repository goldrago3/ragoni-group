// Che cosa è legato all'immobile: l'operazione, i cantieri e le persone della rubrica (agente,
// venditore, notaio…), ognuno con il collegamento alla sua scheda.
import Link from "next/link";
import type { SchedaImmobile } from "@/server/moduli/immobili";
import { Riquadro } from "@/ui";
import { Telefono } from "../../_parti/Telefono";
import { nomeDi } from "../../mercato/valori";
import { NOMI_RUOLI_COLLEGAMENTO, NOMI_STATI_CANTIERE, NOMI_STATI_OPERAZIONE } from "../valori";
import stili from "../scheda.module.css";

type Legami = Pick<SchedaImmobile, "operazione" | "cantieri" | "collegati"> & { beneId: string };

export function Collegamenti({ beneId, operazione, cantieri, collegati }: Legami) {
  const niente = !operazione && cantieri.length === 0 && collegati.length === 0;
  return (
    <Riquadro titolo="Collegamenti">
      {niente ? <p className="grigio piccolo">Nessuna operazione, cantiere o persona collegata.</p> : null}
      {/* Un'operazione parte sempre da un immobile: /operazioni/nuova rifiuta un bene che ne ha già una. */}
      {!operazione ? (
        <p>
          <Link href={`/operazioni/nuova?bene=${beneId}`}>Apri un&apos;operazione</Link>
        </p>
      ) : null}
      {operazione ? (
        <>
          <h4 className={stili.titoletto}>Operazione</h4>
          <ul className={stili.elenco}>
            <li>
              <span className={stili.voceCollegata}>
                <Link href={`/operazioni/${operazione.id}`}>{operazione.codice}</Link>
                <span className={stili.sotto}>{nomeDi(NOMI_STATI_OPERAZIONE, operazione.stato)}</span>
              </span>
            </li>
          </ul>
        </>
      ) : null}
      {cantieri.length > 0 ? (
        <>
          <h4 className={stili.titoletto}>{cantieri.length === 1 ? "Cantiere" : "Cantieri"}</h4>
          <ul className={stili.elenco}>
            {cantieri.map((c) => (
              <li key={c.id}>
                <span className={stili.voceCollegata}>
                  <Link href={`/cantieri/${c.id}`}>{c.codice}</Link>
                  <span className={stili.sotto}>{nomeDi(NOMI_STATI_CANTIERE, c.stato)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {collegati.length > 0 ? (
        <>
          <h4 className={stili.titoletto}>Persone</h4>
          <ul className={stili.elenco}>
            {collegati.map((p) => (
              <li key={p.id}>
                <span className={stili.voceCollegata}>
                  <Link href={`/rubrica/${p.contattoId}`}>{p.nome}</Link>
                  <span className={stili.sotto}>{nomeDi(NOMI_RUOLI_COLLEGAMENTO, p.ruolo)}</span>
                </span>
                <Telefono numero={p.telefono} />
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Riquadro>
  );
}
