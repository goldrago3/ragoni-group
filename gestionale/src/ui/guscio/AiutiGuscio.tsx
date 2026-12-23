"use client";
// Piccoli aiuti da tastiera e da mouse per tutto il guscio. Non disegna niente.
// - «/» oppure Ctrl+K (⌘K sul Mac) porta nel campo di ricerca. Sul Mac la pagina lo dice con il
//   tasto giusto: data-mac su <html>, che il foglio di stile del guscio legge.
// - Le tendine (<details data-tendina>: menu dell'utente, MenuAzioni) si chiudono con Esc,
//   con un clic fuori e quando si cambia pagina. Senza JavaScript si aprono e chiudono lo stesso.
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const TENDINE_APERTE = "details[data-tendina][open]";

function staScrivendo(bersaglio: EventTarget | null) {
  return bersaglio instanceof HTMLElement && (bersaglio.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(bersaglio.tagName));
}

function chiudiTendine(tranne?: Node | null) {
  document.querySelectorAll<HTMLDetailsElement>(TENDINE_APERTE).forEach((tendina) => {
    if (!tranne || !tendina.contains(tranne)) tendina.open = false;
  });
}

export function AiutiGuscio({ idRicerca }: { idRicerca: string }) {
  const percorso = usePathname();
  // Il percorso della pagina già vista: le tendine si chiudono solo quando cambia. Al primo
  // montaggio non si chiude niente, perché una tendina aperta prima che React sia pronto (un clic
  // appena arrivata la pagina) è una scelta della persona: chiuderla adesso la farebbe sparire
  // sotto il dito (l'ha trovato la prova di Renovation nel browser, clic subito dopo l'apertura).
  const percorsoVisto = useRef(percorso);

  useEffect(() => {
    if (percorsoVisto.current === percorso) return;
    percorsoVisto.current = percorso;
    chiudiTendine();
  }, [percorso]);

  useEffect(() => {
    const dati = navigator as Navigator & { userAgentData?: { platform?: string } };
    const piattaforma = dati.userAgentData?.platform ?? navigator.platform ?? "";
    if (/mac|iphone|ipad/i.test(piattaforma)) document.documentElement.dataset.mac = "";
  }, []);

  useEffect(() => {
    const clic = (evento: MouseEvent) => {
      chiudiTendine(evento.target instanceof Node ? evento.target : null);
    };
    const tasto = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") {
        const aperta = document.querySelector<HTMLDetailsElement>(TENDINE_APERTE);
        if (aperta) {
          aperta.open = false;
          aperta.querySelector("summary")?.focus();
        }
        return;
      }
      const scorciatoia = (evento.key === "/" && !staScrivendo(evento.target)) || (evento.key.toLowerCase() === "k" && (evento.metaKey || evento.ctrlKey));
      if (!scorciatoia) return;
      const campo = document.getElementById(idRicerca);
      // Sul telefono il campo della barra è nascosto: la scorciatoia non fa niente.
      if (campo instanceof HTMLInputElement && campo.offsetParent !== null) {
        evento.preventDefault();
        campo.focus();
        campo.select();
      }
    };
    document.addEventListener("click", clic);
    document.addEventListener("keydown", tasto);
    return () => {
      document.removeEventListener("click", clic);
      document.removeEventListener("keydown", tasto);
    };
  }, [idRicerca]);

  return null;
}
