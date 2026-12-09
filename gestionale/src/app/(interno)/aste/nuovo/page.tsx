// Un lotto nuovo con il modulo completo: avviso e immobile, procedura con delegato e custode,
// condizioni dell'asta, visita, come lo seguiamo, max veloce. Di norma entra già tra i lotti vivi;
// dal censimento (?censimento=nuovo) entra tra i nuovi. Per inserire in fretta c'è l'inserimento
// rapido del censimento.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { contattiDelleAste, parametriDelleAste } from "@/server/moduli/aste";
import { IntestazionePagina, parametroTra, Pulsante, type Parametri } from "@/ui";
import { ModuloLotto } from "../_parti/ModuloLotto";
import { AvvisoParametri } from "../_parti/parti";
import { CENSIMENTI_INIZIALI } from "../_parti/regole";
import stili from "../aste.module.css";

export const metadata: Metadata = { title: "Nuovo lotto" };

export default async function PaginaNuovoLotto({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const censimento = parametroTra(parametri, "censimento", CENSIMENTI_INIZIALI, "promosso");
  const [contatti, conti] = await Promise.all([contattiDelleAste(utente), parametriDelleAste(utente)]);
  const zone = conti.maxVeloce ? Object.keys(conti.maxVeloce.uscitePerZona).sort((a, b) => a.localeCompare(b, "it")) : [];
  const annulla = censimento === "promosso" ? "/aste" : "/aste/censimento";

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Aste", href: "/aste" },
          censimento === "promosso" ? { etichetta: "Lotti vivi", href: "/aste" } : { etichetta: "Censimento", href: "/aste/censimento" },
        ]}
        titolo="Nuovo lotto"
        sottotitolo="Dall'avviso di vendita: i doppioni si riconoscono dal link, dall'indirizzo e da tribunale, RGE e lotto."
        azioni={
          <Pulsante href="/aste/censimento?rapido=1#inserimento-rapido" variante="secondario">
            Inserimento rapido
          </Pulsante>
        }
      />
      <div className={stili.pagina}>
        <AvvisoParametri parametri={conti} />
        <ModuloLotto
          lottoId={null}
          iniziali={{ esperimento: "1", censimento, stato: "da_studiare" }}
          delegati={contatti.delegati}
          custodi={contatti.custodi}
          zone={zone}
          frazioneMinima={conti.aste?.offertaMinima ?? null}
          statoModificabile
          eAdmin={utente.eAdmin}
          annulla={annulla}
        />
      </div>
    </>
  );
}
