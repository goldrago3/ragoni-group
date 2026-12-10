// Il sopralluogo concluso in una pagina: il giorno, le ore e quanto è durato, il giudizio, chi
// c'era, la check list rapida voce per voce con le sue note, le note. Le foto sono nella
// sezione accanto, in galleria.
import { formatoOra } from "@/lib/formato";
import type { ContestoBene, Sopralluogo } from "@/server/moduli/sopralluogo";
import { Assente, Avviso, Data, Dato, ElencoDati, EtichettaStato, Pulsante, Sezione, Vuoto } from "@/ui";
import { durata, prossimoPasso, quanteFoto, riassuntoVerifiche, statoCheckList, TONI_ESITI, valoreDi, VOCI_RAPIDE, vociNonViste, type Verifica } from "../valori";
import { Giudizio } from "./Precedenti";
import stili from "../sopralluogo.module.css";

function Ora({ valore }: { valore: string }) {
  return (
    <time dateTime={valore} className="cifre">
      {formatoOra(valore)}
    </time>
  );
}

export function Riepilogo({ sopralluogo: s, foto }: { sopralluogo: Sopralluogo; foto: number }) {
  const quanto = durata(s.quando, s.fine);
  return (
    <Sezione titolo="Com'è andata">
      <ElencoDati colonne={2}>
        <Dato termine="Giorno">
          <Data valore={s.quando} formato="estesa" />
        </Dato>
        <Dato termine="Ore" nota={quanto ?? (s.fine ? undefined : "Fine non segnata")}>
          <Ora valore={s.quando} /> – {s.fine ? <Ora valore={s.fine} /> : <Assente />}
        </Dato>
        <Dato termine="Giudizio">
          <Giudizio giudizio={s.giudizio} />
        </Dato>
        <Dato termine="Foto">{quanteFoto(foto)}</Dato>
        <Dato termine="Chi c'era" largo>
          {s.presenti ?? <Assente />}
        </Dato>
        <Dato termine="Fatto da">{s.autore ?? <Assente />}</Dato>
      </ElencoDati>
    </Sezione>
  );
}

/** Che cosa fare dopo, in una riga: si suggerisce soltanto, gli stati li cambia chi decide. */
export function ProssimoPasso({ sopralluogo: s, contesto }: { sopralluogo: Sopralluogo; contesto: ContestoBene }) {
  const passo = prossimoPasso(s.giudizio, { annuncio: contesto.annuncio?.stato ?? null, lotto: contesto.lotto?.stato ?? null });
  const azione =
    passo.dove === "giudizio" ? (
      <Pulsante href={`/sopralluogo/${s.id}?modifica=1#fine`} variante="secondario" dimensione="piccolo" icona="matita">
        Dai il giudizio
      </Pulsante>
    ) : passo.dove === "checklist" ? (
      <Pulsante href={`/immobili/${contesto.bene.id}#checklist`} variante="secondario" dimensione="piccolo">
        Check list documentale
      </Pulsante>
    ) : undefined;
  return (
    <Avviso tipo="info" titolo="Prossimo passo" azioni={azione}>
      {passo.testo}
    </Avviso>
  );
}

function VoceVerificata({ nome, verifica }: { nome: string; verifica: Verifica }) {
  const valore = valoreDi(verifica);
  return (
    <li className={stili.verifica}>
      <span className={stili.verificaTesta}>
        <strong>{nome}</strong>
        {verifica.esito && valore ? <EtichettaStato tono={TONI_ESITI[verifica.esito]}>{valore}</EtichettaStato> : <EtichettaStato tono="spento">Solo nota</EtichettaStato>}
      </span>
      {verifica.nota ? <p className={stili.notaVerifica}>{verifica.nota}</p> : null}
    </li>
  );
}

/** La check list rapida com'è stata segnata: prima i conti, poi le voci viste, poi quelle non viste. */
export function RiepilogoCheckList({ verifiche }: { verifiche: readonly Verifica[] }) {
  const conti = riassuntoVerifiche(verifiche);
  if (conti.totale === 0) {
    return (
      <Sezione titolo="Check list rapida">
        <Vuoto titolo="Check list non segnata" livello={3} compatto>
          Nessuna voce segnata durante la visita: si aggiunge da «Correggi».
        </Vuoto>
      </Sezione>
    );
  }
  const { voci, altre } = statoCheckList(verifiche);
  const nonViste = vociNonViste(voci);
  return (
    <Sezione titolo="Check list rapida">
      <ul className={stili.conteggi} aria-label="In sintesi">
        {conti.ko > 0 ? (
          <li>
            <EtichettaStato tono="negativo">{conti.ko === 1 ? "1 problema" : `${conti.ko} problemi`}</EtichettaStato>
          </li>
        ) : null}
        {conti.daVerificare > 0 ? (
          <li>
            <EtichettaStato tono="attenzione">{`${conti.daVerificare} da guardare meglio`}</EtichettaStato>
          </li>
        ) : null}
        {conti.ok > 0 ? (
          <li>
            <EtichettaStato tono="positivo">{`${conti.ok} a posto`}</EtichettaStato>
          </li>
        ) : null}
      </ul>
      <ul className={stili.verifiche}>
        {VOCI_RAPIDE.filter((voce) => !nonViste.includes(voce)).map((voce) => {
          const stato = voci[voce.chiave];
          return <VoceVerificata key={voce.chiave} nome={voce.nome} verifica={{ voce: voce.nome, chiave: voce.chiave, esito: stato.esito ?? undefined, nota: stato.nota || undefined }} />;
        })}
        {altre.map((verifica, indice) => (
          <VoceVerificata key={`altra-${indice}`} nome={verifica.voce} verifica={verifica} />
        ))}
      </ul>
      {nonViste.length > 0 ? <p className={stili.nonViste}>Non viste: {nonViste.map((v) => v.nome.toLowerCase()).join(", ")}.</p> : null}
    </Sezione>
  );
}

/** Le note scritte (o dettate) durante la visita, a capo come sono state scritte. */
export function RiepilogoNote({ note }: { note: string | null }) {
  return (
    <Sezione titolo="Note">
      {note ? (
        <p className={stili.note}>{note}</p>
      ) : (
        <Vuoto titolo="Nessuna nota" livello={3} compatto>
          Si aggiungono da «Correggi».
        </Vuoto>
      )}
    </Sezione>
  );
}

/**
 * Le verifiche scritte fuori dalla check list rapida (prima, o da Claude): durante il lavoro si
 * leggono soltanto, e restano salvate così come sono.
 */
export function AltreVerifiche({ verifiche }: { verifiche: readonly Verifica[] }) {
  if (verifiche.length === 0) return null;
  return (
    <Sezione titolo="Altre verifiche" livello={3} descrizione="Scritte fuori dalla check list rapida: restano come sono.">
      <ul className={stili.verifiche}>
        {verifiche.map((verifica, indice) => (
          <VoceVerificata key={`altra-${indice}`} nome={verifica.voce} verifica={verifica} />
        ))}
      </ul>
    </Sezione>
  );
}
