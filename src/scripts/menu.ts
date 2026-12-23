// Il menu del telefono è un elemento <details>: si apre anche senza JavaScript.
// Qui si aggiunge il resto: Esc lo chiude, la pagina sotto non scorre, e l'intestazione
// diventa piena appena si scorre via dalla fotografia.
const menu = document.querySelector<HTMLDetailsElement>("details[data-menu]");

if (menu) {
  menu.addEventListener("toggle", () => document.documentElement.toggleAttribute("data-menu-aperto", menu.open));
  document.addEventListener("keydown", (evento) => {
    if (evento.key !== "Escape" || !menu.open) return;
    menu.open = false;
    menu.querySelector("summary")?.focus();
  });
  // Allargando la finestra il menu del telefono sparisce: non deve restare aperto.
  window.matchMedia("(min-width: 960px)").addEventListener("change", () => (menu.open = false));
}

const intestazione = document.querySelector<HTMLElement>(".intestazione");
if (intestazione) {
  const aggiorna = () => intestazione.toggleAttribute("data-scorsa", window.scrollY > 24);
  aggiorna();
  window.addEventListener("scroll", aggiorna, { passive: true });
}
