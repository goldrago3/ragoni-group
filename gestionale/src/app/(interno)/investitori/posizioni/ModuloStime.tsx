"use client";
// Il modulo delle stime: alla firma (stima all'avvio, tutte le voci della formula) e a ogni
// rendiconto (stime aggiornate, una riga nuova per voce). Ogni voce ha due campi, peggiore e
// target: una stima ha sempre tutti e due. Client solo per useActionState: il controllo vero
// (tipo dei valori, ordine tra peggiore e target, voci della formula) lo rifà il server.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, Campo, CampoData, CampoNumero, GrigliaCampi, Gruppo, Pila, Pulsante } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { aggiornaStimeAzione, firmaAzione } from "../azioni";
import { NOMI_CAMPI_STIME } from "../tipi";
import { campiStima, DESCRIZIONE_VOCI, type Formula, type VoceStima } from "../valori";
import stili from "../investitori.module.css";

export interface ModuloStimeProps {
  modo: "firma" | "aggiorna";
  posizioneId: string;
  formula: Formula;
  voci: readonly VoceStima[];
  iniziali: Readonly<Record<string, string>>;
  /** 'AAAA-MM-GG': la data non può andare oltre. */
  oggi: string;
  annulla: string;
}

function CampiVoce({ voce, valori, errori }: { voce: VoceStima; valori: Readonly<Record<string, string>>; errori: Readonly<Record<string, string>> }) {
  const descrizione = DESCRIZIONE_VOCI[voce];
  const nomi = campiStima(voce);
  const campo = (scenario: "peggiore" | "target") => {
    const nome = nomi[scenario];
    const comune = {
      id: idCampo(nome),
      etichetta: scenario === "peggiore" ? "Peggiore" : "Target",
      nome,
      larghezza: "meta" as const,
      defaultValue: valori[nome],
      errore: errori[nome],
      autoComplete: "off",
    };
    if (descrizione.tipo === "euro") {
      // L'utile nel peggiore può essere negativo: tastiera intera, che ha il segno meno.
      return voce === "utile" ? (
        <Campo key={scenario} {...comune} suffisso="€" numerico placeholder="-5.000" />
      ) : (
        <CampoNumero key={scenario} {...comune} suffisso="€" placeholder="12.500" />
      );
    }
    if (descrizione.tipo === "mese") return <Campo key={scenario} {...comune} placeholder="MM/AAAA" maxLength={7} />;
    return <CampoNumero key={scenario} {...comune} suffisso="mesi" decimali={false} placeholder="18" />;
  };
  return (
    <Gruppo legenda={descrizione.etichetta} descrizione={descrizione.aiuto}>
      <GrigliaCampi>
        {campo("peggiore")}
        {campo("target")}
      </GrigliaCampi>
    </Gruppo>
  );
}

export function ModuloStime({ modo, posizioneId, formula, voci, iniziali, oggi, annulla }: ModuloStimeProps) {
  const [stato, invia, inAttesa] = useActionState(modo === "firma" ? firmaAzione : aggiornaStimeAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};
  const firma = modo === "firma";

  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="id" value={posizioneId} />
      <input type="hidden" name="formula" value={formula} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_STIME} />

      <Pila spazio="sezioni">
        <Gruppo
          legenda={firma ? "Firma" : "Rendiconto"}
          descrizione={
            firma
              ? "Il giorno in cui è firmato il contratto. Se la posizione non ha una data di inizio, vale questa."
              : "Il giorno del rendiconto: da lì valgono le stime nuove."
          }
        >
          <GrigliaCampi>
            <CampoData
              id={idCampo("data")}
              etichetta={firma ? "Data della firma" : "Data del rendiconto"}
              nome="data"
              larghezza="meta"
              max={oggi}
              defaultValue={valori.data}
              errore={errori.data}
              required
            />
          </GrigliaCampi>
        </Gruppo>

        {voci.map((voce) => (
          <CampiVoce key={voce} voce={voce} valori={valori} errori={errori} />
        ))}

        <Gruppo legenda="Nota">
          <GrigliaCampi>
            <AreaTesto
              id={idCampo("nota")}
              etichetta="Da dove vengono i numeri"
              nome="nota"
              righe={3}
              maxLength={1000}
              defaultValue={valori.nota}
              errore={errori.nota}
              aiuto="Piano dell'operazione, stato dei lavori, offerte ricevute. Chi ha la posizione la può leggere nella sua area, insieme alle stime: niente note interne."
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>
      </Pila>

      <BarraAzioni
        nota={
          firma
            ? "Servono tutte le voci, con peggiore e target. Dopo la firma la stima all'avvio non cambia più."
            : "Si scrivono le voci compilate: una riga nuova per ognuna, le precedenti restano nello storico. Svuota i due campi di una voce per non toccarla."
        }
      >
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : firma ? "Firma la posizione" : "Salva le stime"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
