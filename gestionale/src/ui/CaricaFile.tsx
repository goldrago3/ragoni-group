"use client";
// Caricamento di file: un <input type="file"> vero, steso trasparente sopra una zona grande.
// Così il clic, la tastiera e il trascinamento li gestisce il browser; qui si mostrano solo i
// nomi dei file scelti. Con `fotocamera` il telefono apre direttamente la fotocamera posteriore.
import { useId, useState, type ChangeEvent } from "react";
import { formatoNumero } from "@/lib/formato";
import { classi } from "./classi";
import { Icona, Segno } from "./icone";
import stili from "./CaricaFile.module.css";

export interface CaricaFileProps {
  /** Nome del campo nel modulo. */
  nome: string;
  etichetta: string;
  /** Che cosa si può caricare: «PDF o foto, fino a 10 MB ciascuno». */
  aiuto?: string;
  errore?: string;
  /** Tipi accettati, come nell'attributo accept: "image/*,.pdf". */
  accetta?: string;
  multiplo?: boolean;
  /** Sul telefono apre la fotocamera posteriore invece della galleria. */
  fotocamera?: boolean;
  obbligatorio?: boolean;
  /** Scrive «(facoltativo)» accanto all'etichetta, come negli altri campi. */
  facoltativo?: boolean;
  disabilitato?: boolean;
  className?: string;
}

interface FileScelto {
  nome: string;
  peso: string;
}

function peso(byte: number): string {
  if (byte < 1024 * 1024) return `${formatoNumero(Math.max(1, Math.round(byte / 1024)))} kB`;
  return `${formatoNumero(byte / (1024 * 1024), { decimali: 1, minimiDecimali: 1 })} MB`;
}

export function CaricaFile({ nome, etichetta, aiuto, errore, accetta, multiplo, fotocamera, obbligatorio, facoltativo, disabilitato, className }: CaricaFileProps) {
  const id = useId();
  const [scelti, setScelti] = useState<FileScelto[]>([]);
  const [sopra, setSopra] = useState(false);
  const descrizioni = [aiuto ? `${id}-aiuto` : null, errore ? `${id}-errore` : null].filter(Boolean).join(" ") || undefined;

  function cambia(evento: ChangeEvent<HTMLInputElement>) {
    setSopra(false);
    setScelti(Array.from(evento.target.files ?? [], (file) => ({ nome: file.name, peso: peso(file.size) })));
  }

  return (
    <div className={classi(stili.campo, className)} data-errore={errore ? "" : undefined}>
      <label htmlFor={id} className={stili.etichetta}>
        {etichetta}
        {facoltativo ? <span className={stili.facoltativo}> (facoltativo)</span> : null}
      </label>
      <div className={stili.zona} data-sopra={sopra ? "" : undefined} data-disabilitato={disabilitato ? "" : undefined}>
        <input
          id={id}
          name={nome}
          type="file"
          className={stili.input}
          accept={accetta}
          multiple={multiplo}
          capture={fotocamera ? "environment" : undefined}
          required={obbligatorio}
          disabled={disabilitato}
          aria-describedby={descrizioni}
          aria-invalid={errore ? true : undefined}
          onChange={cambia}
          onDragEnter={() => setSopra(true)}
          onDragLeave={() => setSopra(false)}
          onDrop={() => setSopra(false)}
        />
        <Icona nome={fotocamera ? "sopralluogo" : "carica"} dimensione={24} className={stili.icona} />
        <span className={stili.invito}>
          <span className={stili.invitoTocco}>{fotocamera ? "Scatta o scegli una foto" : multiplo ? "Scegli i file" : "Scegli un file"}</span>
          <span className={stili.invitoMouse}>{multiplo ? "Trascina qui i file o fai clic per sceglierli" : "Trascina qui il file o fai clic per sceglierlo"}</span>
        </span>
      </div>
      {aiuto ? (
        <p id={`${id}-aiuto`} className={stili.aiuto}>
          {aiuto}
        </p>
      ) : null}
      {errore ? (
        <p id={`${id}-errore`} className={stili.errore}>
          <Segno tono="negativo" />
          {errore}
        </p>
      ) : null}
      {/* La regione viva c'è sempre: se comparisse insieme ai nomi, i lettori di schermo non li leggerebbero. */}
      <div aria-live="polite" className={stili.annuncio}>
        {scelti.length > 0 ? (
          <ul className={stili.scelti} aria-label="File scelti">
            {scelti.map((file, indice) => (
              <li key={`${file.nome}-${indice}`}>
                <span className={stili.nomeFile}>{file.nome}</span>
                <span className={stili.pesoFile}>{file.peso}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
