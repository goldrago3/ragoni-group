// Invio dei moduli senza ricaricare la pagina. Il controllo vero lo fa il server
// (src/lib/server/richieste.ts): qui si evita solo un viaggio a vuoto per i campi mancanti.

interface Messaggi {
  ok: string;
  generico: string;
  troppe: string;
  invio: string;
  campi: Record<string, string>;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function controlla(modulo: HTMLFormElement): Record<string, string> {
  const errori: Record<string, string> = {};
  const valore = (nome: string) => (new FormData(modulo).get(nome) ?? "").toString().trim();
  const presente = (nome: string) => modulo.elements.namedItem(nome) !== null;
  const tipo = valore("tipo");

  if (presente("nome") && valore("nome").length < 2) errori.nome = "nome";
  if (presente("email")) {
    const email = valore("email");
    if (email ? !EMAIL.test(email) : tipo === "lista") errori.email = "email";
  }
  if (presente("telefono")) {
    const cifre = valore("telefono").replace(/\D/g, "");
    if (valore("telefono") ? cifre.length < 6 || cifre.length > 15 : tipo !== "contatto") {
      errori.telefono = "telefono";
    }
  }
  if (tipo === "contatto" && !valore("email") && !valore("telefono")) errori.email = "recapito";
  if (presente("messaggio") && valore("messaggio").length < 2) errori.messaggio = "messaggio";
  if (presente("indirizzo") && valore("indirizzo").length < 4) errori.indirizzo = "indirizzo";
  if (presente("mq") && !(Number(valore("mq").replace(",", ".")) > 0)) errori.mq = "mq";
  if (presente("consenso") && !valore("consenso")) errori.consenso = "consenso";
  return errori;
}

function mostraErrori(modulo: HTMLFormElement, errori: Record<string, string>, messaggi: Messaggi): void {
  modulo.querySelectorAll<HTMLElement>("[data-errore-di]").forEach((riga) => {
    const campo = riga.dataset.erroreDi ?? "";
    const chiave = errori[campo];
    const controllo = modulo.elements.namedItem(campo);
    riga.hidden = !chiave;
    riga.textContent = chiave ? (messaggi.campi[chiave] ?? messaggi.generico) : "";
    if (controllo instanceof HTMLElement) {
      if (chiave) controllo.setAttribute("aria-invalid", "true");
      else controllo.removeAttribute("aria-invalid");
    }
  });
  const primo = Object.keys(errori)[0];
  const daMettereAFuoco = primo ? modulo.elements.namedItem(primo) : null;
  if (daMettereAFuoco instanceof HTMLElement) daMettereAFuoco.focus();
}

document.querySelectorAll<HTMLFormElement>("form[data-modulo]").forEach((modulo) => {
  const messaggi = JSON.parse(modulo.dataset.messaggi ?? "{}") as Messaggi;
  const bottone = modulo.querySelector<HTMLButtonElement>('button[type="submit"]');
  const errore = modulo.querySelector<HTMLElement>("[data-errore]");
  const esito = modulo.nextElementSibling instanceof HTMLElement && modulo.nextElementSibling.matches("[data-esito]")
    ? modulo.nextElementSibling
    : null;
  const scritta = bottone?.textContent ?? "";

  // L'ora in cui il modulo è comparso: un invio dopo meno di due secondi è quasi sempre automatico.
  const ts = modulo.elements.namedItem("ts");
  if (ts instanceof HTMLInputElement) ts.value = String(Date.now());

  modulo.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (errore) errore.hidden = true;

    const errori = controlla(modulo);
    mostraErrori(modulo, errori, messaggi);
    if (Object.keys(errori).length > 0) return;

    if (bottone) {
      bottone.disabled = true;
      bottone.textContent = messaggi.invio;
    }

    // Copia locale (`npm run copia`): non c'è un server, il modulo mostra solo
    // come si comporta. Nel sito vero questo ramo non esiste.
    if (document.documentElement.hasAttribute("data-senza-server")) {
      await new Promise((fatto) => setTimeout(fatto, 500));
      modulo.hidden = true;
      if (esito) {
        esito.textContent = messaggi.ok;
        esito.hidden = false;
        esito.focus();
      }
      return;
    }

    try {
      const risposta = await fetch(modulo.action, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(modulo))),
      });
      const corpo = (await risposta.json().catch(() => ({}))) as { ok?: boolean; campi?: Record<string, string>; nota?: string };

      if (risposta.ok && corpo.ok) {
        modulo.hidden = true;
        if (esito) {
          esito.textContent = messaggi.ok;
          // Sulle anteprime senza database il server aggiunge una nota: la richiesta non è stata salvata.
          if (typeof corpo.nota === "string" && corpo.nota) {
            const nota = document.createElement("span");
            nota.className = "modulo__esito-nota";
            nota.textContent = corpo.nota;
            esito.append(" ", nota);
          }
          esito.hidden = false;
          esito.focus();
        }
        return;
      }
      if (risposta.status === 422 && corpo.campi) {
        mostraErrori(modulo, corpo.campi, messaggi);
      } else if (errore) {
        errore.textContent = risposta.status === 429 ? messaggi.troppe : messaggi.generico;
        errore.hidden = false;
      }
    } catch {
      if (errore) {
        errore.textContent = messaggi.generico;
        errore.hidden = false;
      }
    }

    if (bottone) {
      bottone.disabled = false;
      bottone.textContent = scritta;
    }
  });
});
