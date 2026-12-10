// Una versione nuova di un gruppo di parametri (solo l'amministratore): il modulo parte dai valori
// in vigore, mostra le differenze e i controlli del motore dei conti, poi salva con data e nota.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { maiuscolaIniziale } from "@/lib/formato";
import { richiediAdmin } from "@/server/contesto";
import { storicoParametri } from "@/server/moduli/impostazioni";
import { Avviso, EtichettaStima, IntestazionePagina, Pila } from "@/ui";
import { eGruppoNoto, formaDi } from "../../forme";
import { nomiDeiCampi, prossimaVersione, valoriIniziali, versioneInVigore } from "../../valori";
import { ModuloVersione } from "./ModuloVersione";
import stili from "../../../impostazioni.module.css";

export const metadata: Metadata = { title: "Nuova versione dei parametri" };

const CHIAVE = /^[a-z][a-z0-9_]{0,59}$/;

export default async function PaginaNuovaVersione({ params }: { params: Promise<{ chiave: string }> }) {
  const utente = await richiediAdmin();
  const { chiave } = await params;
  if (!CHIAVE.test(chiave)) notFound();
  const { oggi, versioni } = await storicoParametri(utente, chiave);
  if (versioni.length === 0 && !eGruppoNoto(chiave)) notFound();

  const inVigore = versioneInVigore(versioni, oggi);
  const base = inVigore ?? prossimaVersione(versioni, oggi) ?? versioni[0] ?? null;
  const forma = formaDi(chiave, base?.valore);
  const iniziali = valoriIniziali(forma.campi, base?.valore);
  const nome = maiuscolaIniziale(forma.nome);

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Parametri", href: "/impostazioni/parametri" },
          { etichetta: nome, href: `/impostazioni/parametri/${chiave}` },
        ]}
        titolo="Nuova versione"
        sottotitolo={`${nome}: la versione in vigore resta nello storico, questa vale dalla data che scegli.`}
      />
      <Pila spazio="sezioni">
        {inVigore?.esempio ? (
          <Avviso tipo="attenzione" titolo="Si parte dai valori di esempio">
            I campi hanno i valori di esempio dell&apos;installazione: scrivi quelli veri. Anche se li lasci uguali, salvando diventano i valori
            veri del gruppo.
          </Avviso>
        ) : null}
        {forma.dedotta ? (
          <Avviso tipo="info">Il gestionale non conosce questo gruppo: i campi sono ricavati dai valori in vigore.</Avviso>
        ) : null}
        {forma.fiscale ? (
          <p className={stili.nota}>
            <EtichettaStima /> Aliquote e imposte di legge vanno confermate col commercialista prima di salvarle.
          </p>
        ) : null}
        <ModuloVersione chiave={chiave} forma={forma} iniziali={iniziali} nomiIniziali={nomiDeiCampi(forma.campi, iniziali)} oggi={oggi} />
      </Pila>
    </>
  );
}
