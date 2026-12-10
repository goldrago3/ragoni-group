"use client";
// Il taccuino e la fine del sopralluogo insieme: concludere salva prima quello che il taccuino
// non ha ancora salvato. Si usa nel sopralluogo in corso e nella correzione di uno concluso.
import type { ReactNode } from "react";
import { Sezione } from "@/ui";
import type { ValoriTaccuino, Giudizio } from "../valori";
import { ModuloChiusura } from "./ModuloChiusura";
import { Taccuino, useTaccuino } from "./Taccuino";

export interface LavoroSopralluogoProps {
  sopralluogoId: string;
  utenteId: string;
  iniziali: ValoriTaccuino;
  persone: readonly string[];
  modo: "concludi" | "correggi";
  inizio: string;
  fine: string | null;
  giudizio: Giudizio | null;
  annulla?: string;
  /** Le verifiche scritte fuori dalla check list rapida: si leggono subito dopo di lei. */
  altreVerifiche?: ReactNode;
  /** Se il sopralluogo è iniziato un altro giorno, l'inizio da mostrare: concludendo si chiede di controllarlo. */
  inizioDiUnAltroGiorno?: ReactNode;
}

export function LavoroSopralluogo({ sopralluogoId, utenteId, iniziali, persone, modo, inizio, fine, giudizio, annulla, altreVerifiche, inizioDiUnAltroGiorno }: LavoroSopralluogoProps) {
  const taccuino = useTaccuino({ sopralluogoId, utenteId, iniziali });
  return (
    <>
      <Taccuino taccuino={taccuino} sopralluogoId={sopralluogoId} persone={persone} dopoCheckList={altreVerifiche} />
      <Sezione titolo={modo === "concludi" ? "Fine del sopralluogo" : "Ore e giudizio"} id="fine">
        <ModuloChiusura
          sopralluogoId={sopralluogoId}
          modo={modo}
          inizio={inizio}
          fine={fine}
          giudizio={giudizio}
          svuota={taccuino.svuota}
          annulla={annulla}
          inizioDiUnAltroGiorno={inizioDiUnAltroGiorno}
        />
      </Sezione>
    </>
  );
}
