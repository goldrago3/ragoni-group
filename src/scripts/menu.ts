// I menu sono elementi <details>: si aprono anche senza JavaScript.
// Qui si aggiunge solo il comportamento: uno aperto alla volta, Esc e clic fuori chiudono,
// e l'intestazione prende il filo sotto appena si scorre la pagina.
const menu = Array.from(document.querySelectorAll<HTMLDetailsElement>("details[data-menu]"));

for (const voce of menu) {
  voce.addEventListener("toggle", () => {
    if (!voce.open) return;
    for (const altra of menu) {
      if (altra !== voce) altra.open = false;
    }
  });
}

document.addEventListener("keydown", (evento) => {
  if (evento.key !== "Escape") return;
  for (const voce of menu) {
    if (voce.open) {
      voce.open = false;
      voce.querySelector("summary")?.focus();
    }
  }
});

document.addEventListener("click", (evento) => {
  for (const voce of menu) {
    if (voce.open && !voce.contains(evento.target as Node)) voce.open = false;
  }
});

const intestazione = document.querySelector<HTMLElement>(".intestazione");
if (intestazione) {
  const aggiorna = () => intestazione.toggleAttribute("data-scorsa", window.scrollY > 24);
  aggiorna();
  window.addEventListener("scroll", aggiorna, { passive: true });
}
