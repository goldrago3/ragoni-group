// I pezzi comuni alle pagine delle Aste: le schede tra le quattro viste, l'offerta minima con il
// segno del triage, il link dell'avviso, delegato e custode da chiamare, la procedura, il menu dei
// comandi di una riga, l'avviso dei parametri di esempio. Componenti server: i comandi sono moduli
// con un'azione del server e funzionano anche senza JavaScript.
import Link from "next/link";
import type { RisultatoTriageAsta } from "@/conti";
import type { ParametriModulo, PersonaLotto } from "@/server/moduli/aste";
import {
  Assente,
  Avviso,
  EtichettaStato,
  Importo,
  MenuAzioni,
  Pulsante,
  Schede,
  SeparatoreAzioni,
  VoceAzione,
} from "@/ui";
import { Telefono } from "../../_parti/Telefono";
import { cambiaCensimentoAzione } from "../azioni";
import {
  descriviTriage,
  linkEsterno,
  NOMI_PASSAGGIO,
  NOMI_TRIAGE,
  ordinale,
  passaggiDa,
  sitoDi,
  testoProcedura,
  type Censimento,
  type Rientro,
} from "./regole";
import stili from "../aste.module.css";

export type VistaAste = "/aste" | "/aste/censimento" | "/aste/esiti" | "/aste/calendario";

/** Lotti vivi, Censimento, Esiti, Calendario: quattro viste a un tocco l'una dall'altra. */
export function SchedeAste({ attiva }: { attiva: VistaAste }) {
  return (
    <Schede
      etichetta="Viste delle aste"
      attiva={attiva}
      schede={[
        { etichetta: "Lotti vivi", href: "/aste" },
        { etichetta: "Censimento", href: "/aste/censimento" },
        { etichetta: "Esiti", href: "/aste/esiti" },
        { etichetta: "Calendario", href: "/aste/calendario" },
      ]}
    />
  );
}

interface DatiTriage {
  offertaMinima: number | null;
  prezzoLimite: number | null;
  triage: RisultatoTriageAsta;
}

/** L'offerta minima con il segno del triage (forma e colore) e, sotto, il giudizio in parole. */
export function MinimaConTriage({ lotto }: { lotto: DatiTriage }) {
  const voce = NOMI_TRIAGE[lotto.triage.colore];
  return (
    <span className={stili.minima}>
      {/* La parola sta sotto, visibile a tutti: niente descrizione ripetuta per il lettore di schermo. */}
      <Importo valore={lotto.offertaMinima} decimali={0} tono={voce.tono} descrizione="" />
      <span className={stili.triageParola}>{descriviTriage(lotto.triage, lotto)}</span>
    </span>
  );
}

/** Il triage come etichetta: segno e parola. */
export function EtichettaTriage({ lotto }: { lotto: DatiTriage }) {
  return <EtichettaStato tono={NOMI_TRIAGE[lotto.triage.colore].tono}>{descriviTriage(lotto.triage, lotto)}</EtichettaStato>;
}

/** Il link dell'avviso di vendita, con il nome corto del sito; si apre in un'altra finestra. */
export function LinkAvviso({ link }: { link: string | null }) {
  const sicuro = linkEsterno(link);
  if (!sicuro) return <Assente />;
  return (
    <a href={sicuro} target="_blank" rel="noopener noreferrer" className={stili.avviso}>
      {sitoDi(sicuro)}
      <span className="solo-lettori"> (avviso di vendita, si apre in un&apos;altra finestra)</span>
    </a>
  );
}

function Persona({ ruolo, persona }: { ruolo: string; persona: PersonaLotto }) {
  return (
    <span className={stili.persona}>
      <span className={stili.ruolo}>{ruolo}</span>
      <Link href={`/rubrica/${persona.id}`}>{persona.nome}</Link>
      <Telefono numero={persona.telefono} />
    </span>
  );
}

/** Delegato e custode: il nome porta alla rubrica, il telefono si tocca per chiamare. */
export function PersoneLotto({ delegato, custode }: { delegato: PersonaLotto | null; custode: PersonaLotto | null }) {
  if (!delegato && !custode) return <Assente />;
  return (
    <span className={stili.persone}>
      {delegato ? <Persona ruolo="Delegato" persona={delegato} /> : null}
      {custode ? <Persona ruolo="Custode" persona={custode} /> : null}
    </span>
  );
}

/** «RGE 123/2024 · lotto 2» e, sotto, il tribunale. */
export function Procedura({ lotto }: { lotto: { tribunale: string | null; rge: string | null; numeroLotto: string | null } }) {
  const procedura = testoProcedura(lotto);
  if (!procedura && !lotto.tribunale) return <Assente />;
  return (
    <span className={stili.procedura}>
      <span>{procedura ?? <Assente />}</span>
      {lotto.tribunale ? <span className={stili.dettaglio}>{lotto.tribunale}</span> : null}
    </span>
  );
}

/** Dopo quanti ribassi rientra, a quale esperimento e con quale offerta minima. */
export function CellaRientro({ rientro }: { rientro: Rientro | null }) {
  if (!rientro) return <Assente />;
  if (rientro.ribassi === 0) {
    return (
      <span className={stili.rientro}>
        <span>Già entro il limite</span>
        <span className={stili.dettaglio}>Da promuovere tra i vivi</span>
      </span>
    );
  }
  return (
    <span className={stili.rientro}>
      <span>
        Al {ordinale(rientro.esperimento)} esperimento, minima <Importo valore={rientro.offertaMinima} decimali={0} />
      </span>
      <span className={stili.dettaglio}>{rientro.ribassi === 1 ? "Dopo un ribasso" : `Dopo ${rientro.ribassi} ribassi`}</span>
    </span>
  );
}

export interface LottoDelMenu {
  id: string;
  beneId: string;
  codice: string;
  censimento: Censimento;
}

/**
 * I comandi di una riga: apri, modifica, esito, passaggi del censimento (un pulsante per
 * passaggio, tutti nello stesso modulo), scheda dell'immobile, scarto col motivo (pagina di
 * conferma). Dopo il comando si torna a `torna`, con filtri e pagina com'erano.
 */
export function MenuLotto({ lotto, torna }: { lotto: LottoDelMenu; torna: string }) {
  const aperto = lotto.censimento !== "chiuso" && lotto.censimento !== "scartato";
  return (
    <form action={cambiaCensimentoAzione} className={stili.menuRiga}>
      <input type="hidden" name="lotto" value={lotto.id} />
      <input type="hidden" name="torna" value={torna} />
      <MenuAzioni etichetta={`Comandi per ${lotto.codice}`} soloIcona allinea="destra">
        <VoceAzione href={`/aste/${lotto.id}`} icona="destra">
          Apri il lotto
        </VoceAzione>
        <VoceAzione href={`/aste/${lotto.id}/modifica`} icona="matita">
          Modifica
        </VoceAzione>
        {aperto ? (
          <VoceAzione href={`/aste/${lotto.id}/esito`} icona="aste">
            Registra l&apos;esito della gara
          </VoceAzione>
        ) : null}
        <SeparatoreAzioni />
        {passaggiDa(lotto.censimento).map((passaggio) => (
          <VoceAzione key={passaggio} type="submit" name="verso" value={passaggio}>
            {NOMI_PASSAGGIO[passaggio].comando}
          </VoceAzione>
        ))}
        <SeparatoreAzioni />
        <VoceAzione href={`/immobili/${lotto.beneId}`} icona="mercato">
          Scheda dell&apos;immobile
        </VoceAzione>
        {aperto ? (
          <>
            <SeparatoreAzioni />
            <VoceAzione href={`/aste/${lotto.id}/scarta?torna=${encodeURIComponent(torna)}`} pericolo>
              Scarta…
            </VoceAzione>
          </>
        ) : null}
      </MenuAzioni>
    </form>
  );
}

/** Parametri mancanti o ancora di esempio: si dice accanto ai numeri che ne dipendono. */
export function AvvisoParametri({ parametri }: { parametri: ParametriModulo }) {
  const diEsempio = [
    parametri.diEsempio.aste ? "aste (offerta minima e ribasso)" : null,
    parametri.diEsempio.maxVeloce ? "max veloce" : null,
  ].filter((gruppo): gruppo is string => gruppo !== null);
  return (
    <>
      {parametri.mancano ? (
        <Avviso
          tipo="errore"
          titolo="Mancano dei parametri"
          azioni={
            <Pulsante href="/impostazioni/parametri" variante="secondario" dimensione="piccolo">
              Apri i parametri
            </Pulsante>
          }
        >
          {parametri.mancano} Triage, offerte minime calcolate e max veloce restano vuoti finché non ci sono.
        </Avviso>
      ) : null}
      {diEsempio.length > 0 ? (
        <Avviso tipo="attenzione" variante="striscia" titolo="Parametri di esempio">
          Valori di esempio per: {diEsempio.join(", ")}. Triage, offerte minime calcolate e max veloce non sono ancora quelli veri.
        </Avviso>
      ) : null}
    </>
  );
}
