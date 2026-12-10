"use client";
// Il taccuino del sopralluogo: la check list rapida (tre valori brevi per voce, un tocco per
// segnare, un altro tocco per togliere, una nota se serve), chi c'era e le note (testo lungo:
// va bene la dettatura della tastiera). Si salva da solo, un pezzo alla volta: un tocco dopo
// un attimo, il testo quando ci si ferma di scrivere, tutto quando si esce dalla pagina. Senza
// rete le modifiche restano nel telefono (bozza) e partono appena la rete torna; se la pagina
// si chiude prima, alla riapertura si possono recuperare. Senza JavaScript «Salva adesso»
// manda tutto il modulo.
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent, type ReactNode } from "react";
import { formatoOra } from "@/lib/formato";
import { AreaTesto, Avviso, Pulsante, Sezione } from "@/ui";
import { salvaTaccuinoAzione, salvaTaccuinoModuloAzione } from "../azioni";
import { applicaBozza, bozzaDelTelefono, chiaveBozza, pulisciBozze, scriviBozza, soloCampi, togliBozza, type Bozza } from "../_lib/bozza";
import { attesaPerTentativo } from "../_lib/coda";
import {
  ESITI,
  MASSIMO_NOTA_VOCE,
  MASSIMO_NOTE,
  VOCI_RAPIDE,
  campiDaSalvare,
  type CampoTaccuino,
  type ChiaveVoce,
  type Esito,
  type StatoVoce,
  type ValoriTaccuino,
  type VoceRapida,
} from "../valori";
import { CampoPresenti } from "./CampoPresenti";
import stili from "../sopralluogo.module.css";

/** Dopo un tocco si salva quasi subito; mentre si scrive, quando ci si ferma. */
const ATTESA_TOCCO = 400;
const ATTESA_TESTO = 1200;

export type StatoSalvataggio =
  | { tipo: "salvato"; alle: string | null }
  | { tipo: "da_salvare" }
  | { tipo: "salvataggio" }
  | { tipo: "senza_rete" }
  | { tipo: "errore"; messaggio: string };

export interface StatoTaccuino {
  valori: ValoriTaccuino;
  salvataggio: StatoSalvataggio;
  /** Le modifiche non salvate di una volta precedente, da recuperare o scartare. */
  bozza: Bozza | null;
  cambiaEsito: (chiave: ChiaveVoce, esito: Esito | null) => void;
  cambiaNotaVoce: (chiave: ChiaveVoce, nota: string) => void;
  cambiaNote: (note: string) => void;
  cambiaPresenti: (presenti: string, tocco: boolean) => void;
  /** Salva subito quello che manca; true se alla fine è tutto salvato. */
  svuota: () => Promise<boolean>;
  recupera: () => void;
  scarta: () => void;
}

export function useTaccuino({ sopralluogoId, utenteId, iniziali }: { sopralluogoId: string; utenteId: string; iniziali: ValoriTaccuino }): StatoTaccuino {
  const router = useRouter();
  const chiave = chiaveBozza(utenteId, sopralluogoId);
  const [valori, setValori] = useState(iniziali);
  const [salvataggio, setSalvataggio] = useState<StatoSalvataggio>({ tipo: "salvato", alle: null });
  const [bozza, setBozza] = useState<Bozza | null>(null);
  // Le stesse cose per i salvataggi, che finiscono dopo: i valori più recenti, i campi da
  // mandare, l'attesa programmata, il salvataggio in viaggio, gli errori di rete di fila.
  const attuali = useRef(iniziali);
  const sporchi = useRef(new Set<CampoTaccuino>());
  const orologio = useRef<number | null>(null);
  const inViaggio = useRef<Promise<boolean> | null>(null);
  const tentativi = useRef(0);

  // La bozza rimasta nel telefono da una volta precedente: si legge dopo l'idratazione. Intanto
  // si tolgono le bozze scadute, così nel telefono non restano oltre la settimana.
  useEffect(() => {
    const attesa = window.setTimeout(() => {
      const adesso = Date.now();
      pulisciBozze(adesso);
      setBozza(bozzaDelTelefono(chiave, adesso));
    }, 0);
    return () => window.clearTimeout(attesa);
  }, [chiave]);

  function annotaBozza() {
    const campi = [...sporchi.current];
    if (campi.length === 0) togliBozza(chiave);
    else scriviBozza(chiave, { campi, valori: soloCampi(attuali.current, campi), scrittaIl: Date.now() });
  }

  function programma(ritardo: number) {
    if (orologio.current !== null) window.clearTimeout(orologio.current);
    orologio.current = window.setTimeout(() => {
      orologio.current = null;
      void salva();
    }, ritardo);
  }

  async function salva(): Promise<boolean> {
    while (inViaggio.current) await inViaggio.current;
    if (sporchi.current.size === 0) return true;
    const campi = [...sporchi.current];
    sporchi.current.clear();
    const dati = new FormData();
    dati.set("sopralluogo", sopralluogoId);
    for (const [nome, valore] of campiDaSalvare(attuali.current, campi)) dati.set(nome, valore);
    setSalvataggio({ tipo: "salvataggio" });
    const viaggio = (async (): Promise<boolean> => {
      try {
        const esito = await salvaTaccuinoAzione(dati);
        if (esito.ok) {
          tentativi.current = 0;
          annotaBozza();
          setSalvataggio(sporchi.current.size === 0 ? { tipo: "salvato", alle: esito.aggiornatoIl ?? null } : { tipo: "da_salvare" });
          return true;
        }
        for (const campo of campi) sporchi.current.add(campo);
        annotaBozza();
        setSalvataggio({ tipo: "errore", messaggio: esito.messaggio ?? "Non salvato: riprova." });
        return false;
      } catch {
        // Rete assente o risposta persa: resta nel telefono e si riprova da soli.
        for (const campo of campi) sporchi.current.add(campo);
        annotaBozza();
        tentativi.current += 1;
        setSalvataggio({ tipo: "senza_rete" });
        programma(attesaPerTentativo(tentativi.current));
        return false;
      }
    })();
    inViaggio.current = viaggio;
    try {
      return await viaggio;
    } finally {
      inViaggio.current = null;
    }
  }

  function cambia(nuovi: ValoriTaccuino, campo: CampoTaccuino, ritardo: number) {
    attuali.current = nuovi;
    setValori(nuovi);
    sporchi.current.add(campo);
    annotaBozza();
    setSalvataggio({ tipo: "da_salvare" });
    programma(ritardo);
  }

  function cambiaVoce(chiaveVoce: ChiaveVoce, stato: StatoVoce, ritardo: number) {
    cambia({ ...attuali.current, voci: { ...attuali.current.voci, [chiaveVoce]: stato } }, `voce:${chiaveVoce}`, ritardo);
  }

  async function svuota(): Promise<boolean> {
    if (orologio.current !== null) {
      window.clearTimeout(orologio.current);
      orologio.current = null;
    }
    await salva();
    return sporchi.current.size === 0;
  }

  // Uscendo dalla pagina (o mettendo il telefono in tasca) si salva subito; quando la rete
  // torna, si riprova senza aspettare.
  const salvaOra = useEffectEvent(() => {
    if (sporchi.current.size === 0) return;
    void svuota();
  });
  // Uscendo con un collegamento del gestionale la pagina si smonta senza pagehide: si salva lo
  // stesso e, se intanto si è tornati a questo sopralluogo (il riepilogo dopo «Correggi»), lo
  // si rilegge, così mostra l'ultima modifica e non quella di prima.
  const salvaUscendo = useEffectEvent(() => {
    if (sporchi.current.size === 0) return;
    const qui = `/sopralluogo/${sopralluogoId}`;
    void svuota().then((salvato) => {
      if (salvato && window.location.pathname === qui) router.refresh();
    });
  });
  useEffect(() => {
    const nascosta = () => {
      if (document.visibilityState === "hidden") salvaOra();
    };
    const subito = () => salvaOra();
    document.addEventListener("visibilitychange", nascosta);
    window.addEventListener("pagehide", subito);
    window.addEventListener("online", subito);
    return () => {
      document.removeEventListener("visibilitychange", nascosta);
      window.removeEventListener("pagehide", subito);
      window.removeEventListener("online", subito);
      salvaUscendo();
    };
  }, []);

  return {
    valori,
    salvataggio,
    bozza,
    cambiaEsito: (chiaveVoce, esito) => cambiaVoce(chiaveVoce, { ...attuali.current.voci[chiaveVoce], esito }, ATTESA_TOCCO),
    cambiaNotaVoce: (chiaveVoce, nota) => cambiaVoce(chiaveVoce, { ...attuali.current.voci[chiaveVoce], nota }, ATTESA_TESTO),
    cambiaNote: (note) => cambia({ ...attuali.current, note }, "note", ATTESA_TESTO),
    cambiaPresenti: (presenti, tocco) => cambia({ ...attuali.current, presenti }, "presenti", tocco ? ATTESA_TOCCO : ATTESA_TESTO),
    svuota,
    recupera: () => {
      if (!bozza) return;
      const nuovi = applicaBozza(attuali.current, bozza);
      attuali.current = nuovi;
      setValori(nuovi);
      for (const campo of bozza.campi) sporchi.current.add(campo);
      setBozza(null);
      annotaBozza();
      setSalvataggio({ tipo: "da_salvare" });
      programma(0);
    },
    scarta: () => {
      setBozza(null);
      if (sporchi.current.size === 0) togliBozza(chiave);
    },
  };
}

function testoSalvataggio(stato: StatoSalvataggio): string {
  switch (stato.tipo) {
    case "salvato":
      return stato.alle ? `Salvato alle ${formatoOra(stato.alle)}.` : "Si salva da solo.";
    case "da_salvare":
      return "Da salvare…";
    case "salvataggio":
      return "Salvo…";
    case "senza_rete":
      return "Senza rete: resta sul telefono e si salva appena torna.";
    case "errore":
      return stato.messaggio;
  }
}

function descriviBozza(bozza: Bozza): string {
  const voci = bozza.campi.filter((campo) => campo.startsWith("voce:")).length;
  const parti = [
    voci > 0 ? (voci === 1 ? "1 voce della check list" : `${voci} voci della check list`) : null,
    bozza.campi.includes("presenti") ? "chi c'era" : null,
    bozza.campi.includes("note") ? "le note" : null,
  ].filter((parte): parte is string => parte !== null);
  return parti.join(", ");
}

/** Una voce della check list rapida: i tre valori come un interruttore a tre posizioni, e la nota. */
function VoceCheckList({ voce, stato, onEsito, onNota }: { voce: VoceRapida; stato: StatoVoce; onEsito: (esito: Esito | null) => void; onNota: (nota: string) => void }) {
  const [notaAperta, setNotaAperta] = useState(false);
  // La nota si apre da sola quando c'è qualcosa che non va: di solito serve dire che cosa.
  const conNota = notaAperta || stato.nota !== "" || stato.esito === "ko" || stato.esito === "da_verificare";
  return (
    <fieldset className={stili.voce}>
      <legend className={stili.nomeVoce}>
        {voce.nome}
        {voce.aiuto ? <span className={stili.aiutoVoce}> · {voce.aiuto}</span> : null}
      </legend>
      <div className={stili.valori}>
        {ESITI.map((esito) => (
          <label key={esito} className={stili.valore} data-esito={esito}>
            <input
              type="radio"
              name={`esito_${voce.chiave}`}
              value={esito}
              checked={stato.esito === esito}
              onChange={() => onEsito(esito)}
              // Un secondo tocco sul valore scelto lo toglie.
              onClick={() => {
                if (stato.esito === esito) onEsito(null);
              }}
            />
            <span>{voce.valori[esito]}</span>
          </label>
        ))}
      </div>
      {conNota ? (
        <input
          type="text"
          name={`nota_${voce.chiave}`}
          className={stili.notaVoce}
          value={stato.nota}
          maxLength={MASSIMO_NOTA_VOCE}
          placeholder="Nota"
          aria-label={`Nota: ${voce.nome}`}
          enterKeyHint="done"
          onChange={(evento) => onNota(evento.target.value)}
        />
      ) : (
        <button type="button" className={stili.aggiungiNota} onClick={() => setNotaAperta(true)} aria-label={`Aggiungi una nota: ${voce.nome}`}>
          + Nota
        </button>
      )}
    </fieldset>
  );
}

export function Taccuino({
  taccuino,
  sopralluogoId,
  persone,
  dopoCheckList,
}: {
  taccuino: StatoTaccuino;
  sopralluogoId: string;
  persone: readonly string[];
  /** Ciò che si legge subito dopo la check list (le verifiche scritte fuori da lei). */
  dopoCheckList?: ReactNode;
}) {
  const { valori, salvataggio, bozza } = taccuino;
  const segnate = VOCI_RAPIDE.filter((voce) => valori.voci[voce.chiave].esito !== null).length;

  function salvaAdesso(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    void taccuino.svuota();
  }

  return (
    <form action={salvaTaccuinoModuloAzione} onSubmit={salvaAdesso} className={stili.taccuino}>
      <input type="hidden" name="sopralluogo" value={sopralluogoId} />
      {bozza ? (
        <Avviso
          tipo="attenzione"
          titolo="Modifiche non salvate"
          azioni={
            <>
              <Pulsante type="button" onClick={taccuino.recupera}>
                Recupera
              </Pulsante>
              <Pulsante type="button" variante="secondario" onClick={taccuino.scarta}>
                Scarta
              </Pulsante>
            </>
          }
        >
          Su questo telefono c&apos;è una bozza non salvata: {descriviBozza(bozza)}.
        </Avviso>
      ) : null}

      <Sezione titolo="Check list rapida" descrizione={`${segnate} di ${VOCI_RAPIDE.length} segnate. Un tocco per scegliere, un altro per togliere.`} id="check-list">
        <div className={stili.voci}>
          {VOCI_RAPIDE.map((voce) => (
            <VoceCheckList
              key={voce.chiave}
              voce={voce}
              stato={valori.voci[voce.chiave]}
              onEsito={(esito) => taccuino.cambiaEsito(voce.chiave, esito)}
              onNota={(nota) => taccuino.cambiaNotaVoce(voce.chiave, nota)}
            />
          ))}
        </div>
      </Sezione>

      {dopoCheckList}

      <Sezione titolo="Chi c'era e note" id="note">
        <div className={stili.campi}>
          <CampoPresenti valore={valori.presenti} onCambia={taccuino.cambiaPresenti} persone={persone} />
          <AreaTesto
            etichetta="Note"
            nome="note"
            righe={6}
            maxLength={MASSIMO_NOTE}
            value={valori.note}
            onChange={(evento) => taccuino.cambiaNote(evento.target.value)}
            aiuto="Scrivi, o detta con il microfono della tastiera."
            facoltativo
          />
        </div>
      </Sezione>

      <div className={stili.salvataggio}>
        <p className={stili.statoSalvataggio} data-tipo={salvataggio.tipo} role="status">
          {testoSalvataggio(salvataggio)}
        </p>
        <Pulsante type="submit" variante="secondario">
          Salva adesso
        </Pulsante>
      </div>
    </form>
  );
}
