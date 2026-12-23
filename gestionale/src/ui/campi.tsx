// Campi dei moduli: etichetta vera (<label for>), aiuto e errore collegati con aria-describedby,
// aria-invalid sugli errori. Campi bianchi con il contorno e gli angoli morbidi, alti 44 px; testo
// a 16 px perché Safari su iPhone non ingrandisca la pagina.
//
// Convenzione: si segnano i campi facoltativi («(facoltativo)»), non quelli obbligatori.
// I numeri si scrivono all'italiana («185.000», «12,5»): i campi numerici sono testo con la
// tastiera numerica, e il server li legge con leggiNumero() di lib/formato.
import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { classi } from "./classi";
import { Icona, Segno } from "./icone";
import stili from "./campi.module.css";

/** Quante colonne prende il campo dentro GrigliaCampi (sul telefono sempre tutta la riga). */
export type LarghezzaCampo = "piena" | "meta" | "terzo" | "due-terzi" | "quarto";

interface CampoBase {
  etichetta: ReactNode;
  /** Nome nel modulo (FormData). */
  nome: string;
  /** Una riga di spiegazione sotto il campo: formato, esempio, da dove prendere il dato. */
  aiuto?: ReactNode;
  /** Il messaggio di errore: che cosa non va e come si corregge. */
  errore?: string;
  /** Scrive «(facoltativo)» accanto all'etichetta. */
  facoltativo?: boolean;
  larghezza?: LarghezzaCampo;
  id?: string;
  className?: string;
}

interface IdCampo {
  id: string;
  descrizioni: string | undefined;
}

/** Etichetta, aiuto ed errore intorno a un controllo; al controllo passa id e descrizioni. */
function Involucro({
  etichetta,
  aiuto,
  errore,
  facoltativo,
  larghezza = "piena",
  id: idDato,
  className,
  children,
}: Omit<CampoBase, "nome"> & { children: (ids: IdCampo) => ReactNode }) {
  const generato = useId();
  const id = idDato ?? generato;
  const idAiuto = `${id}-aiuto`;
  const idErrore = `${id}-errore`;
  const descrizioni = [errore ? idErrore : null, aiuto ? idAiuto : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={classi(stili.campo, className)} data-larghezza={larghezza} data-errore={errore ? "" : undefined}>
      <label htmlFor={id} className={stili.etichetta}>
        {etichetta}
        {facoltativo ? <span className={stili.facoltativo}> (facoltativo)</span> : null}
      </label>
      {children({ id, descrizioni })}
      {errore ? (
        <p id={idErrore} className={stili.errore}>
          <Segno tono="negativo" />
          <span>{errore}</span>
        </p>
      ) : null}
      {aiuto ? (
        <p id={idAiuto} className={stili.aiuto}>
          {aiuto}
        </p>
      ) : null}
    </div>
  );
}

type AttributiInput = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "name" | "type" | "style" | "className" | "size" | "children">;

export interface CampoProps extends CampoBase, AttributiInput {
  tipo?: "text" | "email" | "tel" | "url" | "password" | "search";
  /** Testo fisso prima del valore: «+39», «https://». */
  prefisso?: string;
  /** Testo fisso dopo il valore: «€», «m²», «%», «mesi». */
  suffisso?: string;
  /** Allinea a destra (importi e numeri). */
  numerico?: boolean;
}

/** Campo di testo su una riga. */
export function Campo({ etichetta, nome, aiuto, errore, facoltativo, larghezza, id, className, tipo = "text", prefisso, suffisso, numerico, ...attributi }: CampoProps) {
  return (
    <Involucro etichetta={etichetta} aiuto={aiuto} errore={errore} facoltativo={facoltativo} larghezza={larghezza} id={id} className={className}>
      {({ id: idControllo, descrizioni }) => (
        <div className={stili.controllo} data-numerico={numerico ? "" : undefined} data-disabilitato={attributi.disabled ? "" : undefined}>
          {prefisso ? (
            <span className={stili.affisso} aria-hidden="true">
              {prefisso}
            </span>
          ) : null}
          <input
            id={idControllo}
            name={nome}
            type={tipo}
            className={stili.input}
            aria-describedby={descrizioni}
            aria-invalid={errore ? true : undefined}
            {...attributi}
          />
          {suffisso ? (
            <span className={stili.affisso} aria-hidden="true">
              {suffisso}
            </span>
          ) : null}
        </div>
      )}
    </Involucro>
  );
}

export interface CampoNumeroProps extends Omit<CampoProps, "tipo" | "numerico" | "inputMode"> {
  /** Con i decimali la tastiera del telefono mostra la virgola. */
  decimali?: boolean;
}

/** Numero all'italiana: testo con tastiera numerica, allineato a destra. Il server usa leggiNumero(). */
export function CampoNumero({ decimali = true, ...props }: CampoNumeroProps) {
  return <Campo {...props} tipo="text" numerico inputMode={decimali ? "decimal" : "numeric"} autoComplete="off" />;
}

export type CampoImportoProps = Omit<CampoNumeroProps, "suffisso" | "prefisso">;

/** Importo in euro: «185.000» o «1.234,56», con il simbolo dopo, come si scrive in Italia. */
export function CampoImporto(props: CampoImportoProps) {
  return <CampoNumero {...props} suffisso="€" />;
}

export interface CampoDataProps extends CampoBase, Omit<AttributiInput, "min" | "max"> {
  /** Con l'ora: datetime-local. */
  conOra?: boolean;
  /** Date limite in formato 'AAAA-MM-GG'. */
  min?: string;
  max?: string;
}

/** Data con il calendario del sistema (sul telefono la rotella). Il valore è 'AAAA-MM-GG'. */
export function CampoData({ etichetta, nome, aiuto, errore, facoltativo, larghezza = "terzo", id, className, conOra, ...attributi }: CampoDataProps) {
  return (
    <Involucro etichetta={etichetta} aiuto={aiuto} errore={errore} facoltativo={facoltativo} larghezza={larghezza} id={id} className={className}>
      {({ id: idControllo, descrizioni }) => (
        <div className={stili.controllo} data-disabilitato={attributi.disabled ? "" : undefined}>
          <input
            id={idControllo}
            name={nome}
            type={conOra ? "datetime-local" : "date"}
            className={stili.input}
            aria-describedby={descrizioni}
            aria-invalid={errore ? true : undefined}
            {...attributi}
          />
        </div>
      )}
    </Involucro>
  );
}

export interface Opzione {
  valore: string;
  etichetta: string;
  disabilitata?: boolean;
}

export interface GruppoOpzioni {
  gruppo: string;
  opzioni: readonly Opzione[];
}

export interface SelezioneProps extends CampoBase, Omit<SelectHTMLAttributes<HTMLSelectElement>, "id" | "name" | "style" | "className" | "children"> {
  opzioni: readonly (Opzione | GruppoOpzioni)[];
  /** Prima voce vuota: «Scegli…», «Tutte le zone». */
  vuota?: string;
}

function eGruppo(voce: Opzione | GruppoOpzioni): voce is GruppoOpzioni {
  return "gruppo" in voce;
}

function Opzioni({ opzioni }: { opzioni: readonly Opzione[] }) {
  return opzioni.map((opzione) => (
    <option key={opzione.valore} value={opzione.valore} disabled={opzione.disabilitata}>
      {opzione.etichetta}
    </option>
  ));
}

/** Menu a tendina nativo: sul telefono apre il selettore del sistema. */
export function Selezione({ etichetta, nome, aiuto, errore, facoltativo, larghezza, id, className, opzioni, vuota, ...attributi }: SelezioneProps) {
  return (
    <Involucro etichetta={etichetta} aiuto={aiuto} errore={errore} facoltativo={facoltativo} larghezza={larghezza} id={id} className={className}>
      {({ id: idControllo, descrizioni }) => (
        <div className={stili.controllo} data-disabilitato={attributi.disabled ? "" : undefined}>
          <select
            id={idControllo}
            name={nome}
            className={classi(stili.input, stili.select)}
            aria-describedby={descrizioni}
            aria-invalid={errore ? true : undefined}
            {...attributi}
          >
            {vuota !== undefined ? <option value="">{vuota}</option> : null}
            {opzioni.map((voce) =>
              eGruppo(voce) ? (
                <optgroup key={voce.gruppo} label={voce.gruppo}>
                  <Opzioni opzioni={voce.opzioni} />
                </optgroup>
              ) : (
                <Opzioni key={voce.valore} opzioni={[voce]} />
              ),
            )}
          </select>
          <Icona nome="giu" dimensione={16} className={stili.freccia} />
        </div>
      )}
    </Involucro>
  );
}

export interface AreaTestoProps extends CampoBase, Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id" | "name" | "style" | "className" | "children"> {
  /** Righe visibili: 4 di norma. */
  righe?: number;
}

export function AreaTesto({ etichetta, nome, aiuto, errore, facoltativo, larghezza, id, className, righe = 4, ...attributi }: AreaTestoProps) {
  return (
    <Involucro etichetta={etichetta} aiuto={aiuto} errore={errore} facoltativo={facoltativo} larghezza={larghezza} id={id} className={className}>
      {({ id: idControllo, descrizioni }) => (
        <textarea
          id={idControllo}
          name={nome}
          rows={righe}
          className={stili.area}
          aria-describedby={descrizioni}
          aria-invalid={errore ? true : undefined}
          {...attributi}
        />
      )}
    </Involucro>
  );
}

type AttributiCasella = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "name" | "type" | "style" | "className" | "children" | "value">;

export interface CasellaProps extends AttributiCasella {
  etichetta: ReactNode;
  nome: string;
  /** Il valore inviato se spuntata; di norma "1". */
  valore?: string;
  aiuto?: ReactNode;
  errore?: string;
  larghezza?: LarghezzaCampo;
  id?: string;
  className?: string;
}

/** Casella di spunta con l'etichetta a destra: tutta la riga è cliccabile. */
export function Casella({ etichetta, nome, valore = "1", aiuto, errore, larghezza = "piena", id: idDato, className, ...attributi }: CasellaProps) {
  const generato = useId();
  const id = idDato ?? generato;
  const descrizioni = [errore ? `${id}-errore` : null, aiuto ? `${id}-aiuto` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={classi(stili.spunta, className)} data-larghezza={larghezza} data-errore={errore ? "" : undefined}>
      <input
        id={id}
        name={nome}
        type="checkbox"
        value={valore}
        className={stili.casella}
        aria-describedby={descrizioni}
        aria-invalid={errore ? true : undefined}
        {...attributi}
      />
      <div className={stili.spuntaTesto}>
        <label htmlFor={id} className={stili.spuntaEtichetta}>
          {etichetta}
        </label>
        {aiuto ? (
          <p id={`${id}-aiuto`} className={stili.aiuto}>
            {aiuto}
          </p>
        ) : null}
        {errore ? (
          <p id={`${id}-errore`} className={stili.errore}>
            <Segno tono="negativo" />
            <span>{errore}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}

export type InterruttoreProps = Omit<CasellaProps, "errore">;

/**
 * Interruttore acceso/spento per le impostazioni che valgono subito («Avvisi per email»).
 * È una casella con role="switch": i lettori di schermo dicono «attivato» o «disattivato».
 */
export function Interruttore({ etichetta, nome, valore = "1", aiuto, larghezza = "piena", id: idDato, className, ...attributi }: InterruttoreProps) {
  const generato = useId();
  const id = idDato ?? generato;
  return (
    <div className={classi(stili.interruttore, className)} data-larghezza={larghezza}>
      <div className={stili.spuntaTesto}>
        <label htmlFor={id} className={stili.spuntaEtichetta}>
          {etichetta}
        </label>
        {aiuto ? (
          <p id={`${id}-aiuto`} className={stili.aiuto}>
            {aiuto}
          </p>
        ) : null}
      </div>
      <span className={stili.interruttoreControllo}>
        <input
          id={id}
          name={nome}
          type="checkbox"
          role="switch"
          value={valore}
          className={stili.interruttoreInput}
          aria-describedby={aiuto ? `${id}-aiuto` : undefined}
          {...attributi}
        />
        <span className={stili.binario} aria-hidden="true" />
        <span className={stili.statoSi} aria-hidden="true">
          Sì
        </span>
        <span className={stili.statoNo} aria-hidden="true">
          No
        </span>
      </span>
    </div>
  );
}

export interface SceltaProps {
  legenda: ReactNode;
  nome: string;
  opzioni: readonly (Opzione & { descrizione?: string })[];
  /** Il valore scelto all'inizio. */
  valore?: string;
  aiuto?: ReactNode;
  errore?: string;
  /** In riga (poche opzioni corte) o in colonna (di norma). */
  inRiga?: boolean;
  obbligatorio?: boolean;
  larghezza?: LarghezzaCampo;
  className?: string;
}

/** Scelta tra poche opzioni (pulsanti radio), tutte visibili: meglio di un menu sotto le 5 voci. */
export function Scelta({ legenda, nome, opzioni, valore, aiuto, errore, inRiga, obbligatorio, larghezza = "piena", className }: SceltaProps) {
  const id = useId();
  const descrizioni = [errore ? `${id}-errore` : null, aiuto ? `${id}-aiuto` : null].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset
      className={classi(stili.scelta, className)}
      data-larghezza={larghezza}
      data-in-riga={inRiga ? "" : undefined}
      data-errore={errore ? "" : undefined}
      aria-describedby={descrizioni}
    >
      <legend className={stili.etichetta}>{legenda}</legend>
      {errore ? (
        <p id={`${id}-errore`} className={stili.errore}>
          <Segno tono="negativo" />
          <span>{errore}</span>
        </p>
      ) : null}
      <div className={stili.opzioni}>
        {opzioni.map((opzione) => {
          const idOpzione = `${id}-${opzione.valore}`;
          return (
            <div key={opzione.valore} className={stili.opzione}>
              <input
                id={idOpzione}
                type="radio"
                name={nome}
                value={opzione.valore}
                defaultChecked={valore === opzione.valore}
                disabled={opzione.disabilitata}
                required={obbligatorio}
                className={stili.radio}
              />
              <label htmlFor={idOpzione} className={stili.spuntaEtichetta}>
                {opzione.etichetta}
                {opzione.descrizione ? <span className={stili.aiuto}>{opzione.descrizione}</span> : null}
              </label>
            </div>
          );
        })}
      </div>
      {aiuto ? (
        <p id={`${id}-aiuto`} className={stili.aiuto}>
          {aiuto}
        </p>
      ) : null}
    </fieldset>
  );
}

export interface GruppoProps {
  /** Il titolo del gruppo: «Dati catastali», «Condizioni dell'asta». */
  legenda: ReactNode;
  children: ReactNode;
  /** Una riga sotto il titolo. */
  descrizione?: ReactNode;
  className?: string;
}

/** Un gruppo di campi con il suo titolo (<fieldset> e <legend>). Dentro, di solito, GrigliaCampi. */
export function Gruppo({ legenda, children, descrizione, className }: GruppoProps) {
  return (
    <fieldset className={classi(stili.gruppo, className)} data-pannello="">
      <legend className={stili.legenda}>{legenda}</legend>
      {descrizione ? <p className={stili.gruppoDescrizione}>{descrizione}</p> : null}
      <div className={stili.gruppoCorpo}>{children}</div>
    </fieldset>
  );
}

/** Griglia a 12 colonne per i campi: ognuno dice quanto è largo con `larghezza`. */
export function GrigliaCampi({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={classi(stili.griglia, className)}>{children}</div>;
}
