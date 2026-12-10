// Il sopralluogo. In corso si lavora dal telefono: «Scatta foto» nella fascia in basso, la coda
// delle foto che salgono una alla volta, la check list rapida, chi c'era, le note e la fine con
// il giudizio. Concluso si legge il riepilogo con le foto in galleria e il collegamento alla
// scheda immobile; «Correggi» (?modifica=1) riapre gli stessi campi senza rimetterlo in corso.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { adesso, formatoData } from "@/lib/formato";
import { linkFoto } from "@/server/documenti";
import { richiediInterno } from "@/server/contesto";
import { leggiSopralluogo, type SchedaSopralluogo } from "@/server/moduli/sopralluogo";
import {
  Data,
  Galleria,
  IntestazionePagina,
  MenuAzioni,
  parametro,
  Pila,
  SeparatoreAzioni,
  Sezione,
  VoceAzione,
  Vuoto,
  type Foto,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../../_parti/NomeImmobile";
import { NoteAi } from "../../_parti/NoteAi";
import { Storico } from "../../_parti/Storico";
import { AllaPorta, ChecklistDocumentale } from "../_parti/AllaPorta";
import { AzioneConcluso } from "../_parti/AzioneConcluso";
import { CaricaFoto } from "../_parti/CaricaFoto";
import { FotoSopralluogo } from "../_parti/ContestoFoto";
import { Eliminazione } from "../_parti/Eliminazione";
import { LavoroSopralluogo } from "../_parti/LavoroSopralluogo";
import { Giudizio } from "../_parti/Precedenti";
import { PulsanteScatta } from "../_parti/PulsanteScatta";
import { AltreVerifiche, ProssimoPasso, Riepilogo, RiepilogoCheckList, RiepilogoNote } from "../_parti/Riepilogo";
import { riapriAzione } from "../azioni";
import { NOMI_CAMPI_STORICO } from "../tipi";
import { statoCheckList, stessoGiorno, type ValoriTaccuino } from "../valori";
import stili from "../sopralluogo.module.css";

export const metadata: Metadata = { title: "Sopralluogo" };

/** Le foto salvate, in galleria: i link firmati scadono, la pagina li rifà a ogni apertura. */
async function galleriaDi(scheda: SchedaSopralluogo): Promise<{ foto: Foto[]; altri: number }> {
  const immagini = scheda.foto.filter((f) => f.mime.startsWith("image/"));
  const link = await linkFoto(immagini);
  const foto = immagini.flatMap((f): Foto[] => {
    const src = link.get(f.id);
    return src ? [{ src, alt: f.titolo, larghezza: 1200, altezza: 900 }] : [];
  });
  return { foto, altri: scheda.foto.length - foto.length };
}

function FotoSalvate({ foto, altri, beneId, vuoto }: { foto: Foto[]; altri: number; beneId: string; vuoto?: string }) {
  return (
    <>
      {foto.length > 0 ? <Galleria foto={foto} etichetta="Foto del sopralluogo" fitta /> : null}
      {foto.length === 0 && altri === 0 && vuoto ? (
        <Vuoto titolo="Nessuna foto" livello={3} compatto>
          {vuoto}
        </Vuoto>
      ) : null}
      {altri > 0 ? (
        <p className={stili.schedaRiga}>
          {altri === 1 ? "1 file non si può mostrare qui" : `${altri} file non si possono mostrare qui`}: è tra i documenti della{" "}
          <Link href={`/immobili/${beneId}`}>scheda immobile</Link>.
        </p>
      ) : null}
    </>
  );
}

export default async function PaginaSopralluogo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const scheda = await leggiSopralluogo(utente, id);
  if (!scheda) notFound();
  const { sopralluogo: s, bene } = scheda;
  const { foto, altri } = await galleriaDi(scheda);
  const correggi = !s.inCorso && parametro(parametri, "modifica") === "1";
  const { voci, altre } = statoCheckList(s.verifiche);
  const iniziali: ValoriTaccuino = { note: s.note ?? "", presenti: s.presenti ?? "", voci };
  const schedaImmobile = `/immobili/${bene.id}`;
  const indirizzo = `/sopralluogo/${s.id}`;
  const nome = <NomeImmobile beneId={bene.id} codice={bene.codice} nome={bene.nome} />;
  const briciole = [{ etichetta: "Sopralluogo", href: "/sopralluogo" }];
  const lavoro = {
    sopralluogoId: s.id,
    utenteId: utente.id,
    iniziali,
    persone: scheda.persone,
    inizio: s.quando,
    fine: s.fine,
    giudizio: s.giudizio,
    // Riaperto, o concluso in ritardo: concludendo si chiede di controllare l'inizio.
    inizioDiUnAltroGiorno: stessoGiorno(s.quando, adesso().toISOString()) ? undefined : <Data valore={s.quando} formato="data-ora" />,
  };

  if (s.inCorso) {
    return (
      <FotoSopralluogo key={s.id} utenteId={utente.id} sopralluogoId={s.id} etichetta={bene.codice}>
        <IntestazionePagina
          briciole={briciole}
          sopratitolo={nome}
          titolo="Sopralluogo in corso"
          sottotitolo={
            <>
              Iniziato <Data valore={s.quando} formato="data-ora" />
              {s.autore ? ` da ${s.autore}` : ""}
            </>
          }
          azioni={
            <MenuAzioni etichetta="Vai a">
              <VoceAzione href="#foto" icona="carica">
                Foto
              </VoceAzione>
              <VoceAzione href="#check-list" icona="documenti">
                Check list rapida
              </VoceAzione>
              <VoceAzione href="#note" icona="matita">
                Chi c&apos;era e note
              </VoceAzione>
              <VoceAzione href="#fine" icona="destra">
                Concludi
              </VoceAzione>
              <VoceAzione href="#alla-porta" icona="utente">
                Chi chiamare
              </VoceAzione>
              <SeparatoreAzioni />
              <VoceAzione href={schedaImmobile} icona="destra">
                Scheda immobile
              </VoceAzione>
            </MenuAzioni>
          }
          azionePrincipale={<PulsanteScatta />}
        />
        <Pila spazio="sezioni">
          <MessaggioFlash parametri={parametri} />
          <Sezione titolo="Foto" id="foto" descrizione="Salgono una alla volta: se la rete è lenta aspettano sul telefono e ripartono da sole.">
            <div className={stili.foto}>
              <CaricaFoto />
              <FotoSalvate foto={foto} altri={altri} beneId={bene.id} />
            </div>
          </Sezione>
          <LavoroSopralluogo {...lavoro} modo="concludi" altreVerifiche={<AltreVerifiche verifiche={altre} />} />
          <AllaPorta contesto={scheda} />
          <ChecklistDocumentale beneId={bene.id} checklist={scheda.checklist} />
          <NoteAi utente={utente} legame={{ beneId: bene.id }} />
          <Eliminazione sopralluogoId={s.id} codice={bene.codice} foto={scheda.foto.length} />
        </Pila>
      </FotoSopralluogo>
    );
  }

  if (correggi) {
    return (
      <FotoSopralluogo key={s.id} utenteId={utente.id} sopralluogoId={s.id} etichetta={bene.codice}>
        <IntestazionePagina
          briciole={[...briciole, { etichetta: `Sopralluogo del ${formatoData(s.quando)}`, href: indirizzo }]}
          sopratitolo={nome}
          titolo="Correggi il sopralluogo"
          sottotitolo="Check list, chi c'era e note si salvano da sole; ore e giudizio con «Salva»."
        />
        <Pila spazio="sezioni">
          <MessaggioFlash parametri={parametri} />
          <LavoroSopralluogo {...lavoro} modo="correggi" annulla={indirizzo} altreVerifiche={<AltreVerifiche verifiche={altre} />} />
          <Sezione titolo="Foto" id="foto">
            <div className={stili.foto}>
              <FotoSalvate foto={foto} altri={altri} beneId={bene.id} />
              <CaricaFoto etichetta="Aggiungi foto" />
            </div>
          </Sezione>
        </Pila>
      </FotoSopralluogo>
    );
  }

  const riapri = `riapri-${s.id}`;
  return (
    <FotoSopralluogo key={s.id} utenteId={utente.id} sopralluogoId={s.id} etichetta={bene.codice}>
      <IntestazionePagina
        briciole={briciole}
        sopratitolo={nome}
        titolo={
          <>
            Sopralluogo del <Data valore={s.quando} formato="estesa" />
          </>
        }
        sottotitolo={<Giudizio giudizio={s.giudizio} />}
        azioni={
          <MenuAzioni>
            <VoceAzione href={`${indirizzo}?modifica=1`} icona="matita">
              Correggi
            </VoceAzione>
            <VoceAzione type="submit" form={riapri} icona="sopralluogo">
              Riapri il sopralluogo
            </VoceAzione>
            <SeparatoreAzioni />
            <VoceAzione href={`${schedaImmobile}#checklist`} icona="documenti">
              Check list documentale
            </VoceAzione>
            <VoceAzione href={`/sopralluogo/nuovo?bene=${bene.id}`} icona="piu">
              Nuovo sopralluogo
            </VoceAzione>
          </MenuAzioni>
        }
        azionePrincipale={<AzioneConcluso scheda={schedaImmobile} />}
      />
      <form id={riapri} action={riapriAzione} hidden>
        <input type="hidden" name="sopralluogo" value={s.id} />
      </form>
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        <Riepilogo sopralluogo={s} foto={scheda.foto.length} />
        <ProssimoPasso sopralluogo={s} contesto={scheda} />
        <Sezione titolo="Foto" id="foto">
          <div className={stili.foto}>
            <FotoSalvate foto={foto} altri={altri} beneId={bene.id} vuoto="Nessuna foto in questo sopralluogo: si aggiungono anche adesso." />
            <CaricaFoto etichetta="Aggiungi foto" />
          </div>
        </Sezione>
        <RiepilogoCheckList verifiche={s.verifiche} />
        <RiepilogoNote note={s.note} />
        <ChecklistDocumentale beneId={bene.id} checklist={scheda.checklist} />
        <NoteAi utente={utente} legame={{ beneId: bene.id }} />
        <Storico utente={utente} tabella="sopralluoghi" rigaId={s.id} nomi={NOMI_CAMPI_STORICO} />
        <Eliminazione sopralluogoId={s.id} codice={bene.codice} foto={scheda.foto.length} />
      </Pila>
    </FotoSopralluogo>
  );
}
