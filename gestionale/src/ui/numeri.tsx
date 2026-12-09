// Numeri, importi e date nelle pagine. Il testo viene sempre da lib/formato.ts; il valore grezzo
// resta in un attributo (<data value>, <time dateTime>) per chi copia e per le prove.
// Il tono colora solo il numero e il suo segno, mai lo sfondo, e ha sempre una parola per chi
// usa un lettore di schermo. Un valore che manca è «—», letto «non disponibile».
import {
  adesso,
  aData,
  dataIso,
  eData,
  eNumero,
  formatoData,
  formatoDataBreve,
  formatoDataEstesa,
  formatoDataOra,
  formatoEuro,
  formatoEuroMq,
  formatoGiorno,
  formatoMese,
  formatoNumero,
  formatoPercentuale,
  formatoRelativo,
  formatoSuperficie,
  giorniTra,
  ASSENTE,
  type DataIngresso,
  type Lingua,
} from "@/lib/formato";
import { classi } from "./classi";
import { Segno } from "./icone";
import { parolaTono, tonoDaSoglie, tonoScadenza, type Soglie, type Tono } from "./tono";
import stili from "./numeri.module.css";

const NON_DISPONIBILE: Record<Lingua, string> = { it: "non disponibile", en: "not available" };

/** Il trattino dei valori mancanti, con la parola per i lettori di schermo. */
export function Assente({ lingua = "it", className }: { lingua?: Lingua; className?: string }) {
  return (
    <span className={classi(stili.assente, className)} data-assente="">
      <span aria-hidden="true">{ASSENTE}</span>
      <span className="solo-lettori">{NON_DISPONIBILE[lingua]}</span>
    </span>
  );
}

/** Come si giudica un numero: con le soglie (calcolo) oppure con un tono deciso da chi chiama. */
export interface GiudizioNumero {
  /** Prezzi: `{ obiettivo: max, limite, meglio: "basso" }`; ROI: `{ obiettivo, limite: minimo, meglio: "alto" }`. */
  soglie?: Soglie;
  /** Tono deciso da chi chiama: vince sulle soglie. */
  tono?: Tono;
  /** La parola per i lettori di schermo; di norma quella del tono («in target», «borderline»…). */
  descrizione?: string;
  /** false = niente segno colorato prima del numero (per esempio quando la riga ha già un'etichetta). */
  conSegno?: boolean;
  lingua?: Lingua;
  className?: string;
}

interface ValoreProps extends GiudizioNumero {
  testo: string;
  grezzo: number;
}

function Valore({ testo, grezzo, soglie, tono, descrizione, conSegno = true, lingua = "it", className }: ValoreProps) {
  const giudizio = tono ?? (soglie ? tonoDaSoglie(grezzo, soglie) : "neutro");
  const parola = descrizione ?? parolaTono(giudizio, lingua);
  return (
    <data value={String(grezzo)} className={classi(stili.numero, className)} data-tono={giudizio}>
      {conSegno && giudizio !== "neutro" ? <Segno tono={giudizio} className={stili.segno} /> : null}
      {testo}
      {parola ? <span className="solo-lettori"> ({parola})</span> : null}
    </data>
  );
}

export interface ImportoProps extends GiudizioNumero {
  valore: number | null | undefined;
  /** 2 per movimenti e fatture, 0 per prezzi e stime degli immobili. */
  decimali?: number;
  /** true = «+1.200 €» per i positivi: scostamenti e variazioni. */
  segno?: boolean;
  /** true = euro al metro quadro («2.150 €/m²»). */
  alMq?: boolean;
}

/**
 *   <Importo valore={185000} decimali={0} soglie={{ obiettivo: max, limite, meglio: "basso" }} />
 */
export function Importo({ valore, decimali = 2, segno = false, alMq = false, lingua = "it", ...giudizio }: ImportoProps) {
  if (!eNumero(valore)) return <Assente lingua={lingua} className={giudizio.className} />;
  const testo = alMq ? formatoEuroMq(valore, { lingua }) : formatoEuro(valore, { decimali, lingua, segno });
  return <Valore testo={testo} grezzo={valore} lingua={lingua} {...giudizio} />;
}

export interface PercentualeProps extends GiudizioNumero {
  /** In frazione, come nel motore dei conti: 0,1141 = 11,41%. */
  frazione: number | null | undefined;
  decimali?: number;
  /** Decimali minimi: con 0, 0,25 diventa «25%» e non «25,00%». */
  minimiDecimali?: number;
  segno?: boolean;
}

export function Percentuale({ frazione, decimali = 2, minimiDecimali, segno = false, lingua = "it", ...giudizio }: PercentualeProps) {
  if (!eNumero(frazione)) return <Assente lingua={lingua} className={giudizio.className} />;
  const testo = formatoPercentuale(frazione, { decimali, minimiDecimali, lingua, segno });
  return <Valore testo={testo} grezzo={frazione} lingua={lingua} {...giudizio} />;
}

export interface NumeroProps extends GiudizioNumero {
  valore: number | null | undefined;
  decimali?: number;
  /** Unità dopo il numero, con lo spazio che non va a capo: «12 giorni», «3 lotti». */
  unita?: string;
}

export function Numero({ valore, decimali = 0, unita, lingua = "it", ...giudizio }: NumeroProps) {
  if (!eNumero(valore)) return <Assente lingua={lingua} className={giudizio.className} />;
  const numero = formatoNumero(valore, { decimali, minimiDecimali: 0, lingua });
  return <Valore testo={unita ? `${numero} ${unita}` : numero} grezzo={valore} lingua={lingua} {...giudizio} />;
}

export function Superficie({ mq, decimali = 0, lingua = "it", className }: { mq: number | null | undefined; decimali?: number; lingua?: Lingua; className?: string }) {
  if (!eNumero(mq)) return <Assente lingua={lingua} className={className} />;
  return (
    <data value={String(mq)} className={classi(stili.numero, className)}>
      {formatoSuperficie(mq, { decimali, lingua })}
    </data>
  );
}

export type FormatoData = "normale" | "breve" | "estesa" | "giorno" | "mese" | "data-ora";

const FORMATTATORI: Record<FormatoData, (valore: DataIngresso, lingua: Lingua) => string> = {
  normale: (valore, lingua) => formatoData(valore, { lingua }),
  breve: (valore, lingua) => formatoDataBreve(valore, { lingua }),
  estesa: (valore, lingua) => formatoDataEstesa(valore, { lingua }),
  giorno: (valore, lingua) => formatoGiorno(valore, { lingua }),
  mese: (valore, lingua) => formatoMese(valore, { lingua }),
  "data-ora": (valore, lingua) => formatoDataOra(valore, { lingua }),
};

/** L'attributo dateTime: il giorno a Roma, oppure l'istante preciso se conta anche l'ora. */
function attributoData(valore: DataIngresso, conOra: boolean): string {
  return conOra ? aData(valore).toISOString() : dataIso(valore);
}

export interface DataProps {
  valore: DataIngresso | null | undefined;
  /** normale «07/12/2026», breve «7 dic», estesa «7 dicembre 2026», giorno «lunedì 7 dicembre», mese, data-ora. */
  formato?: FormatoData;
  lingua?: Lingua;
  className?: string;
}

export function Data({ valore, formato = "normale", lingua = "it", className }: DataProps) {
  if (!eData(valore)) return <Assente lingua={lingua} className={className} />;
  return (
    <time dateTime={attributoData(valore, formato === "data-ora")} className={classi(stili.data, className)}>
      {FORMATTATORI[formato](valore, lingua)}
    </time>
  );
}

export interface DataRelativaProps {
  valore: DataIngresso | null | undefined;
  /** evento = «tra 3 giorni», «2 giorni fa»; scadenza = «scade domani», «scaduto da 2 giorni», con il tono. */
  tipo?: "evento" | "scadenza";
  /** Il giorno da cui contare: di norma oggi. Passalo nelle prove e quando la pagina lo conosce già. */
  oggi?: DataIngresso;
  /** Giorni di preavviso: entro questi una scadenza è «da attenzionare». */
  preavviso?: number;
  /** Sotto, in piccolo, la data esatta. Di norma sì. */
  mostraData?: boolean;
  lingua?: Lingua;
  className?: string;
}

/**
 *   <DataRelativa valore={lotto.dataAsta} tipo="scadenza" />   →  ◆ tra 3 giorni / 10/12/2026
 */
export function DataRelativa({ valore, tipo = "evento", oggi, preavviso = 7, mostraData = true, lingua = "it", className }: DataRelativaProps) {
  if (!eData(valore)) return <Assente lingua={lingua} className={className} />;
  const giorno = oggi ?? adesso();
  const tono: Tono = tipo === "scadenza" ? tonoScadenza(giorniTra(giorno, valore), preavviso) : "neutro";
  return (
    <time dateTime={dataIso(valore)} className={classi(stili.relativa, className)} data-tono={tono}>
      <span className={stili.relativaTesto}>
        {tono !== "neutro" ? <Segno tono={tono} className={stili.segno} /> : null}
        {formatoRelativo(valore, { oggi: giorno, lingua, tipo })}
      </span>
      {mostraData ? (
        <span className={stili.relativaData}>
          <span className="solo-lettori">, </span>
          {formatoData(valore, { lingua })}
        </span>
      ) : null}
    </time>
  );
}
