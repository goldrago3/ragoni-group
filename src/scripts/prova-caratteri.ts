// «Prova caratteri»: il selettore in basso a sinistra, visibile solo in locale e nell'anteprima.
// Cambia l'attributo data-carattere su <html>; le varianti sono in testa a global.css.
const barra = document.querySelector<HTMLElement>("[data-prova-caratteri]");

if (barra) {
  const bottoni = Array.from(barra.querySelectorAll<HTMLButtonElement>("button[data-carattere]"));
  const segna = () => {
    const attuale = document.documentElement.dataset.carattere ?? "";
    for (const bottone of bottoni) {
      bottone.setAttribute("aria-pressed", String((bottone.dataset.carattere ?? "") === attuale));
    }
  };

  for (const bottone of bottoni) {
    bottone.addEventListener("click", () => {
      const scelta = bottone.dataset.carattere ?? "";
      if (scelta) document.documentElement.dataset.carattere = scelta;
      else delete document.documentElement.dataset.carattere;
      try {
        if (scelta) localStorage.setItem("abbinamento", scelta);
        else localStorage.removeItem("abbinamento");
      } catch {
        // Senza archivio del browser la scelta vale solo per questa pagina.
      }
      segna();
    });
  }
  segna();
}
