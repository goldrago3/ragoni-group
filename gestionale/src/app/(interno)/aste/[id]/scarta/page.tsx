// La conferma dello scarto di un lotto, con il motivo: esce da vivi, watchlist e calendario e resta
// nel censimento con il motivo, per non ristudiarlo. Dopo si torna dove si era (?torna=, solo
// pagine delle Aste).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { schedaLotto } from "@/server/moduli/aste";
import { Avviso, IntestazionePagina, parametro, Pulsante, type Parametri } from "@/ui";
import { NomeImmobile } from "../../../_parti/NomeImmobile";
import { ModuloScarto } from "../../_parti/ModuloScarto";
import { ritornoSicuro, testoProcedura } from "../../_parti/regole";
import stili from "../../aste.module.css";

export const metadata: Metadata = { title: "Scarta il lotto" };

export default async function PaginaScartaLotto({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const scheda = await schedaLotto(utente, id);
  if (!scheda) notFound();
  const { lotto } = scheda;
  const torna = ritornoSicuro(parametro(parametri, "torna"), `/aste/${lotto.id}`);
  const aperto = lotto.censimento !== "chiuso" && lotto.censimento !== "scartato";

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Aste", href: "/aste" },
          { etichetta: testoProcedura(lotto) ?? lotto.codice, href: `/aste/${lotto.id}` },
        ]}
        sopratitolo={<NomeImmobile beneId={lotto.beneId} codice={lotto.codice} nome={lotto.nome} />}
        titolo="Scartare il lotto?"
        sottotitolo="Esce dai lotti vivi, dalla watchlist e dal calendario. Resta nel censimento con il motivo e si rimette tra i nuovi in un tocco."
      />
      <div className={stili.pagina}>
        {aperto ? (
          <ModuloScarto lottoId={lotto.id} torna={torna} />
        ) : (
          <Avviso
            tipo="info"
            titolo={lotto.censimento === "scartato" ? "Il lotto è già scartato" : "Il lotto è chiuso"}
            azioni={
              <Pulsante href={`/aste/${lotto.id}`} variante="secondario" dimensione="piccolo">
                Torna al lotto
              </Pulsante>
            }
          >
            {lotto.censimento === "scartato" ? `Motivo: ${lotto.motivoScarto ?? "non scritto"}.` : "Un lotto chiuso non si scarta: è già fuori da vivi e watchlist."}
          </Avviso>
        )}
      </div>
    </>
  );
}
