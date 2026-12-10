// Il registro dei motori delle foto: uno per persona e sopralluogo, che vive quanto la scheda
// del browser. La pagina del sopralluogo prende da qui il suo motore e, smontandosi, lo lascia
// lavorare: cambiando pagina nel gestionale le foto continuano a salire, e tornando la pagina
// ritrova lo stesso motore (uno nuovo rileggerebbe dal telefono anche la foto ancora in viaggio
// e la caricherebbe due volte). Qui stanno anche gli ascolti che valgono per tutta la scheda:
// la rete che torna e la pagina che torna in primo piano fanno ripartire subito le foto in
// attesa; chiudere o ricaricare la scheda con foto da caricare chiede conferma.
// Solo nel browser: sul server un registro sarebbe condiviso tra le richieste di tutti.
import type { MotoreFoto } from "./motore";

interface Voce {
  utenteId: string;
  sopralluogoId: string;
  motore: MotoreFoto;
}

const motori = new Map<string, Voce>();
let inAscolto = false;
let confermaAllaChiusura = false;

function chiave(utenteId: string, sopralluogoId: string): string {
  return `${utenteId}:${sopralluogoId}`;
}

function riprendiTutti(): void {
  for (const { motore } of motori.values()) motore.riprendi();
}

function inPrimoPiano(): void {
  if (document.visibilityState === "visible") riprendiTutti();
}

function chiediConferma(evento: BeforeUnloadEvent): void {
  evento.preventDefault();
}

/** La conferma alla chiusura c'è solo mentre qualche foto è da caricare (le foto restano comunque nel telefono). */
function aggiornaConferma(): void {
  const serve = [...motori.values()].some(({ motore }) => motore.daCaricare() > 0);
  if (serve === confermaAllaChiusura) return;
  confermaAllaChiusura = serve;
  if (serve) window.addEventListener("beforeunload", chiediConferma);
  else window.removeEventListener("beforeunload", chiediConferma);
}

/** Il motore di questa persona per questo sopralluogo: quello già al lavoro nella scheda, o uno nuovo (crea). */
export function motoreDi(utenteId: string, sopralluogoId: string, crea: () => MotoreFoto): MotoreFoto {
  const k = chiave(utenteId, sopralluogoId);
  const voce = motori.get(k);
  if (voce) return voce.motore;
  const motore = crea();
  motori.set(k, { utenteId, sopralluogoId, motore });
  motore.iscrivi(aggiornaConferma);
  if (!inAscolto) {
    inAscolto = true;
    window.addEventListener("online", riprendiTutti);
    document.addEventListener("visibilitychange", inPrimoPiano);
  }
  return motore;
}

/** Il motore al lavoro nella scheda per questo sopralluogo, se c'è. */
export function motoreAttivo(utenteId: string, sopralluogoId: string): MotoreFoto | null {
  return motori.get(chiave(utenteId, sopralluogoId))?.motore ?? null;
}

/** Ascolta i motori di questa persona (chi mostra le foto rimaste); restituisce come smettere. */
export function iscriviMotori(utenteId: string, ascoltatore: () => void): () => void {
  const smetti = [...motori.values()].filter((voce) => voce.utenteId === utenteId).map(({ motore }) => motore.iscrivi(ascoltatore));
  return () => {
    for (const fine of smetti) fine();
  };
}
