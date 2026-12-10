// Il prospetto di ripartizione, a schermo e in stampa: dalla cassa del libro cassa alla cassa da
// ripartire, poi per ogni partecipante capitale restituito, interessi, quota dell'utile e compenso
// di gestione (motore dei conti, ripartisciOperazione). Le imposte sono una stima, sempre detta.
import Link from "next/link";
import type { RigaRipartizione } from "@/conti";
import { formatoData, formatoDataOra, formatoEuro, formatoPercentuale } from "@/lib/formato";
import { Avviso, Dato, ElencoDati, EtichettaStima, Importo, Percentuale, Sezione, Tabella, TESTO_STIMA, Vuoto, type Colonna } from "@/ui";
import { PREFISSO_TASCA, type ProspettoSalvato } from "../valori";
import stili from "../operazioni.module.css";

/** I numeri di contorno: ricavi e costi del libro cassa (colonne della versione salvata). */
export interface Contorno {
  ricavi: number | null;
  costi: number | null;
  utile: number | null;
}

const NOMI_FORMULE_MOTORE: Record<string, string> = {
  prestito_fisso: "Prestito a rendimento fisso",
  quota_utile: "Quota dell'utile",
  socio: "Socio",
  conto_investitore: "Per suo conto, con compenso",
};

function eDiTasca(riga: Pick<RigaRipartizione, "id">): boolean {
  return riga.id.startsWith(PREFISSO_TASCA);
}

function nomeRiga(riga: RigaRipartizione): string {
  return riga.nome;
}

function formulaRiga(riga: RigaRipartizione): string {
  return eDiTasca(riga) ? "Spese pagate di tasca: rientrano come prestito senza interessi" : (NOMI_FORMULE_MOTORE[riga.formula] ?? riga.formula);
}

function compenso(riga: RigaRipartizione): number {
  return Math.round((riga.compensoRicevuto - riga.compensoPagato) * 100) / 100;
}

function somma(righe: readonly RigaRipartizione[], campo: (r: RigaRipartizione) => number): number {
  return Math.round(righe.reduce((s, r) => s + campo(r), 0) * 100) / 100;
}

/** Il prospetto sullo schermo. `contatti` collega una riga (id della posizione) alla scheda della persona. */
export function Prospetto({ p, contorno, contatti }: { p: ProspettoSalvato; contorno: Contorno; contatti?: ReadonlyMap<string, string> }) {
  const r = p.risultato;
  if (!r) {
    return <Vuoto titolo="Questo prospetto non ha i dati del motore">Non si legge la ripartizione: ricalcola e salva una nuova versione.</Vuoto>;
  }
  const errori = r.controlli.filter((c) => c.livello === "errore");
  const avvisi = r.controlli.filter((c) => c.livello === "avviso");
  const colonne: readonly Colonna<RigaRipartizione>[] = [
    {
      chiave: "nome",
      titolo: "Chi",
      principale: true,
      cella: (riga) => {
        const contatto = contatti?.get(riga.id);
        return (
          <span className={stili.nomeCella}>
            {contatto ? <Link href={`/investitori/${contatto}`}>{nomeRiga(riga)}</Link> : nomeRiga(riga)}
            <span className="grigio piccolo">{formulaRiga(riga)}</span>
          </span>
        );
      },
    },
    { chiave: "versato", titolo: "Capitale versato", tipo: "numero", cella: (riga) => <Importo valore={riga.capitaleVersato} /> },
    { chiave: "restituito", titolo: "Capitale restituito", tipo: "numero", cella: (riga) => <Importo valore={riga.capitaleRestituito} /> },
    { chiave: "interessi", titolo: "Interessi", tipo: "numero", cella: (riga) => <Importo valore={riga.interessi} /> },
    { chiave: "utile", titolo: "Quota dell'utile", tipo: "numero", cella: (riga) => <Importo valore={riga.quotaUtile} /> },
    { chiave: "compenso", titolo: "Compenso di gestione", tipo: "numero", cella: (riga) => <Importo valore={compenso(riga)} segno /> },
    { chiave: "totale", titolo: "Riceve", tipo: "numero", cella: (riga) => <Importo valore={riga.totale} /> },
    {
      chiave: "perdita",
      titolo: "Perdita",
      tipo: "numero",
      telefono: "nascondi",
      cella: (riga) => (riga.perditaCapitale > 0 || riga.interessiNonPagati > 0 ? <Importo valore={-(riga.perditaCapitale + riga.interessiNonPagati)} /> : "—"),
    },
  ];
  const totali = {
    versato: <Importo valore={somma(r.righe, (x) => x.capitaleVersato)} />,
    restituito: <Importo valore={somma(r.righe, (x) => x.capitaleRestituito)} />,
    interessi: <Importo valore={somma(r.righe, (x) => x.interessi)} />,
    utile: <Importo valore={somma(r.righe, (x) => x.quotaUtile)} />,
    compenso: <Importo valore={somma(r.righe, compenso)} segno />,
    totale: <Importo valore={somma(r.righe, (x) => x.totale)} />,
  };

  return (
    <>
      {errori.length > 0 ? (
        <Avviso tipo="errore" titolo="Il prospetto non torna">
          <ul>
            {errori.map((c, i) => (
              <li key={`${c.codice}-${i}`}>{c.messaggio}</li>
            ))}
          </ul>
        </Avviso>
      ) : null}
      {avvisi.length > 0 ? (
        <Avviso tipo="attenzione" titolo="Da leggere prima di approvare">
          <ul>
            {avvisi.map((c, i) => (
              <li key={`${c.codice}-${i}`}>{c.messaggio}</li>
            ))}
          </ul>
        </Avviso>
      ) : null}

      <Sezione titolo="Dalla cassa all'utile" livello={3}>
        <ElencoDati>
          {p.libro ? (
            <>
              <Dato termine="Saldo del conto (libro cassa)" numero>
                <Importo valore={p.libro.saldo} />
              </Dato>
              <Dato termine="Impegni ancora da pagare" numero nota="uscite previste">
                <Importo valore={-p.libro.bloccato} />
              </Dato>
            </>
          ) : null}
          {p.rettifica !== null && p.rettifica !== 0 ? (
            <Dato termine="Rettifica scritta a mano" numero nota="rispetto al libro cassa">
              <Importo valore={p.rettifica} segno />
            </Dato>
          ) : null}
          <Dato termine="Cassa da ripartire" numero totale>
            <Importo valore={p.cassaDaRipartire} />
          </Dato>
          <Dato termine="Incassi (ricavi)" numero>
            <Importo valore={contorno.ricavi} />
          </Dato>
          <Dato termine="Spese (costi, anche di tasca)" numero>
            <Importo valore={contorno.costi === null ? null : -contorno.costi} />
          </Dato>
          <Dato termine="Utile dell'operazione" numero totale nota="prima delle imposte">
            <Importo valore={contorno.utile} />
          </Dato>
          <Dato termine="Utile da dividere per quote" numero nota="dopo capitali e interessi">
            <Importo valore={r.utile} />
          </Dato>
          {r.perditaTotale > 0 ? (
            <Dato termine="Perdita" numero>
              <Importo valore={-r.perditaTotale} />
            </Dato>
          ) : null}
          {r.utileNonRipartito > 0 ? (
            <Dato termine="Utile senza quote" numero nota="da decidere">
              <Importo valore={r.utileNonRipartito} />
            </Dato>
          ) : null}
        </ElencoDati>
      </Sezione>

      <Tabella
        didascalia="Chi riceve che cosa"
        larga
        colonne={colonne}
        righe={r.righe}
        chiave={(riga) => riga.id}
        totali={totali}
        etichettaTotali="Totale"
        vuoto={<Vuoto titolo="Nessun partecipante" compatto>Servono posizioni firmate o spese pagate di tasca.</Vuoto>}
        nota="Ordine: prima i prestiti con gli interessi e le spese di tasca, poi i capitali, poi l'utile per quote e il compenso di gestione."
      />

      {r.beneficiariEsterni.length > 0 ? (
        <ElencoDati>
          {r.beneficiariEsterni.map((b) => (
            <Dato key={b.beneficiario} termine={`Compenso di gestione a ${b.beneficiario}`} numero>
              <Importo valore={b.importo} />
            </Dato>
          ))}
        </ElencoDati>
      ) : null}

      <Sezione titolo="Imposte" livello={3} descrizione={<EtichettaStima />}>
        {p.imposte && p.imposte.aliquota !== null ? (
          <ElencoDati>
            <Dato termine="Imposta sull'utile" numero nota={<>aliquota <Percentuale frazione={p.imposte.aliquota} decimali={1} /> dai parametri in vigore</>}>
              <Importo valore={p.imposte.imposta === null ? null : -p.imposte.imposta} />
            </Dato>
            <Dato termine="Utile netto dell'operazione" numero totale>
              <Importo valore={p.imposte.utileNetto} />
            </Dato>
          </ElencoDati>
        ) : (
          <p className="grigio">Parametri fiscali mancanti: l&apos;imposta non si stima.</p>
        )}
        {p.imposte?.parametriEsempio ? <p className={stili.piccolo}>L&apos;aliquota è ancora un valore di esempio: va scritta quella vera in Impostazioni.</p> : null}
      </Sezione>

      {p.ipotesi.length > 0 ? (
        <Sezione titolo="Ipotesi" livello={3}>
          <ul className={stili.ipotesi}>
            {p.ipotesi.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </Sezione>
      ) : null}
    </>
  );
}

/** Il prospetto da stampare: tabella semplice, imposte con la dicitura della stima, firme. */
export function ProspettoStampa({
  p,
  contorno,
  codice,
  nome,
  versione,
  stato,
  approvataIl,
  approvataDa,
}: {
  p: ProspettoSalvato;
  contorno: Contorno;
  codice: string;
  nome: string;
  versione: number | null;
  stato: string;
  approvataIl?: string | null;
  approvataDa?: string | null;
}) {
  const r = p.risultato;
  if (!r) return null;
  const euro = (v: number | null) => (v === null ? "—" : formatoEuro(v));
  return (
    <section className={stili.stampa}>
      <h1>
        Prospetto di ripartizione · {codice}
      </h1>
      <p>{nome}</p>
      <p>
        {versione !== null ? `Versione ${versione} · ${stato}` : "Calcolo non salvato"}
        {p.calcolatoIl ? ` · calcolato il ${formatoDataOra(p.calcolatoIl)}` : ""}
        {approvataIl ? ` · approvata il ${formatoData(approvataIl)}${approvataDa ? ` da ${approvataDa}` : ""}` : ""}
      </p>

      <h2>Dalla cassa all&apos;utile</h2>
      <table className={stili.tabellaStampa}>
        <tbody>
          {p.libro ? (
            <>
              <tr>
                <td>Saldo del conto (libro cassa)</td>
                <td>{euro(p.libro.saldo)}</td>
              </tr>
              <tr>
                <td>Impegni ancora da pagare</td>
                <td>{euro(-p.libro.bloccato)}</td>
              </tr>
            </>
          ) : null}
          {p.rettifica !== null && p.rettifica !== 0 ? (
            <tr>
              <td>Rettifica scritta a mano</td>
              <td>{euro(p.rettifica)}</td>
            </tr>
          ) : null}
          <tr>
            <td>Cassa da ripartire</td>
            <td>{euro(p.cassaDaRipartire)}</td>
          </tr>
          <tr>
            <td>Incassi (ricavi)</td>
            <td>{euro(contorno.ricavi)}</td>
          </tr>
          <tr>
            <td>Spese (costi)</td>
            <td>{euro(contorno.costi === null ? null : -contorno.costi)}</td>
          </tr>
          <tr>
            <td>Utile dell&apos;operazione, prima delle imposte</td>
            <td>{euro(contorno.utile)}</td>
          </tr>
          <tr>
            <td>Utile da dividere per quote</td>
            <td>{euro(r.utile)}</td>
          </tr>
          {r.perditaTotale > 0 ? (
            <tr>
              <td>Perdita</td>
              <td>{euro(-r.perditaTotale)}</td>
            </tr>
          ) : null}
        </tbody>
      </table>

      <h2>Chi riceve che cosa</h2>
      <table className={stili.tabellaStampa}>
        <thead>
          <tr>
            <th scope="col">Partecipante</th>
            <th scope="col">Capitale versato</th>
            <th scope="col">Capitale restituito</th>
            <th scope="col">Interessi</th>
            <th scope="col">Quota utile</th>
            <th scope="col">Compenso</th>
            <th scope="col">Riceve</th>
          </tr>
        </thead>
        <tbody>
          {r.righe.map((riga) => (
            <tr key={riga.id}>
              <td>
                {nomeRiga(riga)}
                <br />
                <small>{formulaRiga(riga)}</small>
              </td>
              <td>{euro(riga.capitaleVersato)}</td>
              <td>{euro(riga.capitaleRestituito)}</td>
              <td>{euro(riga.interessi)}</td>
              <td>{euro(riga.quotaUtile)}</td>
              <td>{formatoEuro(compenso(riga), { segno: true })}</td>
              <td>{euro(riga.totale)}</td>
            </tr>
          ))}
          {r.beneficiariEsterni.map((b) => (
            <tr key={`esterno-${b.beneficiario}`}>
              <td>Compenso di gestione a {b.beneficiario}</td>
              <td />
              <td />
              <td />
              <td />
              <td>{euro(b.importo)}</td>
              <td>{euro(b.importo)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>Totale</td>
            <td>{euro(somma(r.righe, (x) => x.capitaleVersato))}</td>
            <td>{euro(somma(r.righe, (x) => x.capitaleRestituito))}</td>
            <td>{euro(somma(r.righe, (x) => x.interessi))}</td>
            <td>{euro(somma(r.righe, (x) => x.quotaUtile))}</td>
            <td>{formatoEuro(somma(r.righe, compenso), { segno: true })}</td>
            <td>{euro(Math.round((somma(r.righe, (x) => x.totale) + r.beneficiariEsterni.reduce((s, b) => s + b.importo, 0)) * 100) / 100)}</td>
          </tr>
        </tfoot>
      </table>

      <h2>Imposte · {TESTO_STIMA}</h2>
      {p.imposte && p.imposte.aliquota !== null ? (
        <p>
          Imposta sull&apos;utile stimata {euro(p.imposte.imposta)} (aliquota {formatoPercentuale(p.imposte.aliquota, { decimali: 1 })}
          {p.imposte.parametriEsempio ? ", valore di esempio" : ""}); utile netto stimato {euro(p.imposte.utileNetto)}.
        </p>
      ) : (
        <p>Parametri fiscali mancanti: imposta non stimata.</p>
      )}

      {p.ipotesi.length > 0 ? (
        <>
          <h2>Ipotesi</h2>
          {p.ipotesi.map((i) => (
            <p key={i}>{i}</p>
          ))}
        </>
      ) : null}

      <div className={stili.firme}>
        <p>Per Ragoni Group</p>
        <p>Per presa visione</p>
      </div>
    </section>
  );
}
