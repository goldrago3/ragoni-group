// Impostazioni › Parametri: i gruppi in vigore con la data di validità, il segno «esempio» e la
// prossima versione già decisa. Li legge anche il socio; le versioni nuove le crea l'amministratore.
import type { Metadata } from "next";
import { maiuscolaIniziale } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { storicoParametri, type VersioneParametri } from "@/server/moduli/impostazioni";
import { Assente, Avviso, Data, EtichettaStato, EtichettaStima, IntestazionePagina, Numero, Tabella, Vuoto, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { SchedeImpostazioni } from "../_parti/SchedeImpostazioni";
import { formaDi, GRUPPI_NOTI } from "./forme";
import { prossimaVersione, versioneInVigore } from "./valori";
import stili from "../impostazioni.module.css";

export const metadata: Metadata = { title: "Parametri" };

type RigaGruppo = {
  chiave: string;
  nome: string;
  descrizione: string;
  fiscale: boolean;
  inVigore: VersioneParametri | null;
  prossima: VersioneParametri | null;
  versioni: number;
};

const COLONNE: Colonna<RigaGruppo>[] = [
  {
    chiave: "gruppo",
    titolo: "Gruppo",
    principale: true,
    larghezza: "larga",
    cella: (r) => (
      <>
        {r.nome}
        <span className={stili.descrizione}>{r.descrizione}</span>
        {r.fiscale ? <EtichettaStima /> : null}
      </>
    ),
  },
  {
    chiave: "stato",
    titolo: "Stato",
    telefono: "testa",
    cella: (r) =>
      !r.inVigore ? (
        <EtichettaStato tono="negativo">Mancante</EtichettaStato>
      ) : r.inVigore.esempio ? (
        <EtichettaStato tono="attenzione" descrizione="valori di esempio, da sostituire">
          Esempio
        </EtichettaStato>
      ) : (
        <EtichettaStato tono="positivo">In vigore</EtichettaStato>
      ),
  },
  { chiave: "dal", titolo: "In vigore dal", larghezza: "stretta", cella: (r) => (r.inVigore ? <Data valore={r.inVigore.validoDal} /> : <Assente />) },
  { chiave: "prossima", titolo: "Prossima versione", larghezza: "stretta", cella: (r) => (r.prossima ? <Data valore={r.prossima.validoDal} /> : <Assente />) },
  { chiave: "versioni", titolo: "Versioni", tipo: "numero", telefono: "nascondi", cella: (r) => <Numero valore={r.versioni} /> },
];

export default async function PaginaParametri({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const { oggi, versioni } = await storicoParametri(utente);

  const chiavi = [...new Set([...GRUPPI_NOTI, ...versioni.map((v) => v.chiave)])];
  const righe: RigaGruppo[] = chiavi.map((chiave) => {
    const delGruppo = versioni.filter((v) => v.chiave === chiave);
    const forma = formaDi(chiave, null);
    return {
      chiave,
      nome: maiuscolaIniziale(forma.nome),
      descrizione: forma.descrizione,
      fiscale: Boolean(forma.fiscale),
      inVigore: versioneInVigore(delGruppo, oggi),
      prossima: prossimaVersione(delGruppo, oggi),
      versioni: delGruppo.length,
    };
  });
  const diEsempio = righe.filter((r) => r.inVigore?.esempio);
  const mancanti = righe.filter((r) => !r.inVigore);

  return (
    <>
      <IntestazionePagina
        titolo="Parametri"
        sottotitolo="Aliquote, provvigioni, soglie e listini usati dai conti. Ogni modifica è una versione nuova con la sua data: lo storico resta."
      >
        <SchedeImpostazioni attiva="/impostazioni/parametri" eAdmin={utente.eAdmin} />
      </IntestazionePagina>
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {mancanti.length > 0 ? (
          <Avviso tipo="errore" titolo="Parametri mancanti">
            {mancanti.map((r) => r.nome).join(", ")}: nessuna versione in vigore oggi. I conti che li usano si fermano con un messaggio.
          </Avviso>
        ) : null}
        {!utente.eAdmin ? (
          <Avviso tipo="info" variante="striscia">
            Puoi leggere i parametri e il loro storico. Le versioni nuove le crea l&apos;amministratore.
          </Avviso>
        ) : null}
        <Tabella
          didascalia="Gruppi di parametri"
          colonne={COLONNE}
          righe={righe}
          chiave={(r) => r.chiave}
          collegamento={(r) => `/impostazioni/parametri/${r.chiave}`}
          vuoto={<Vuoto titolo="Nessun gruppo di parametri" />}
        />
        {/* L'avviso che ci sono parametri di esempio lo dà già la striscia in cima a ogni pagina: qui resta solo che cosa fare. */}
        {diEsempio.length > 0 ? (
          <p className={stili.nota}>
            I gruppi segnati «Esempio» hanno ancora i valori messi all&apos;installazione, perché il codice è pubblico.{" "}
            {utente.eAdmin ? "Apri il gruppo e crea una versione con i valori veri." : "Li sostituisce l'amministratore."}
          </p>
        ) : null}
        <p className={stili.nota}>
          Imposte, aliquote e IVA dei gruppi segnati danno numeri che sono una stima, da validare col commercialista.
        </p>
      </div>
    </>
  );
}
