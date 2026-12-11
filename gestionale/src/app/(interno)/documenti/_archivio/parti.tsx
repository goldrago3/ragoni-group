// Pezzi delle pagine dell'archivio, senza stato: i legami di un documento (codice che porta alla
// scheda, nome sotto) e le etichette di chi lo vede. I collegamenti vanno solo alle schede che chi
// guarda può aprire: un collaboratore apre i cantieri, non immobili, operazioni o rubrica.
import Link from "next/link";
import type { RigaArchivio } from "@/server/moduli/archivio-documenti";
import { Assente, EtichettaStato } from "@/ui";
import { NomeImmobile } from "../../_parti/NomeImmobile";
import stili from "./archivio.module.css";

function Codice({ href, codice, nome }: { href: string | null; codice: string | null; nome: string | null }) {
  const testa = codice ?? nome ?? "—";
  return (
    <span className={stili.legame}>
      {href ? (
        <Link href={href} className={stili.legameCodice}>
          {testa}
        </Link>
      ) : (
        <span className={stili.legameCodice}>{testa}</span>
      )}
      {codice && nome ? <span className={stili.legameNome}>{nome}</span> : null}
    </span>
  );
}

/** Immobile, operazione, cantiere e persona del documento, uno sotto l'altro. */
export function Legami({ documento: d, interno }: { documento: RigaArchivio; interno: boolean }) {
  const voci = [
    d.bene_id && d.bene_codice && d.bene_nome ? (
      <li key="bene">
        <NomeImmobile beneId={d.bene_id} codice={d.bene_codice} nome={d.bene_nome} collegamento={interno} />
      </li>
    ) : null,
    d.operazione_id ? (
      <li key="operazione">
        <Codice href={interno ? `/operazioni/${d.operazione_id}` : null} codice={d.operazione_codice} nome={d.operazione_nome ?? "Operazione"} />
      </li>
    ) : null,
    d.cantiere_id ? (
      <li key="cantiere">
        <Codice href={`/cantieri/${d.cantiere_id}`} codice={d.cantiere_codice} nome={d.cantiere_nome ?? "Cantiere"} />
      </li>
    ) : null,
    d.contatto_id && d.contatto_nome ? (
      <li key="persona">
        <Codice href={interno ? `/rubrica/${d.contatto_id}` : null} codice={null} nome={d.contatto_nome} />
      </li>
    ) : null,
  ].filter(Boolean);
  if (voci.length === 0) return <Assente />;
  return <ul className={stili.legami}>{voci}</ul>;
}

/** Le etichette brevi di chi, oltre a noi, vede il documento. */
export function Visibilita({ documento: d }: { documento: Pick<RigaArchivio, "tipo" | "visibile_cliente" | "visibile_investitori" | "visibile_collaboratori"> }) {
  if (d.tipo === "identita") return <EtichettaStato tono="attenzione">Solo amministratore</EtichettaStato>;
  const etichette = [
    d.visibile_cliente ? "Cliente" : null,
    d.visibile_investitori ? "Investitori" : null,
    d.visibile_collaboratori ? "Collaboratori" : null,
  ].filter((e): e is string => e !== null);
  if (etichette.length === 0) return <EtichettaStato tono="spento">Solo noi</EtichettaStato>;
  return (
    <span className={stili.etichette}>
      {etichette.map((e) => (
        <EtichettaStato key={e} tono="neutro">
          {e}
        </EtichettaStato>
      ))}
    </span>
  );
}
