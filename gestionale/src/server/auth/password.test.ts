// Le regole delle password nuove (password.ts) e l'elenco delle più usate (password-comuni.ts).
import { describe, expect, it } from "vitest";
import { controllaPassword, MASSIMO_BYTE, MINIMO_CARATTERI } from "./password";
import { PASSWORD_COMUNI, passwordComune } from "./password-comuni";

const PERSONA = { email: "persona.finta@esempio.test", nome: "Persona Inventata" };
const elenco = PASSWORD_COMUNI.split("\n").filter(Boolean);

describe("elenco delle password più usate", () => {
  it("ha 10.000 password diverse, in minuscolo, che passerebbero le regole di lunghezza", () => {
    expect(elenco).toHaveLength(10_000);
    expect(new Set(elenco).size).toBe(10_000);
    for (const password of elenco) {
      expect(password).toBe(password.toLowerCase());
      expect(Array.from(password).length).toBeGreaterThanOrEqual(MINIMO_CARATTERI);
      expect(Buffer.byteLength(password, "utf8")).toBeLessThanOrEqual(MASSIMO_BYTE);
    }
  });

  it("riconosce una password dell'elenco senza guardare maiuscole e minuscole", () => {
    expect(passwordComune("qwerty123456")).toBe(true);
    expect(passwordComune("QWERTY123456")).toBe(true);
    expect(passwordComune(elenco[0] as string)).toBe(true);
    expect(passwordComune((elenco.at(-1) as string).toUpperCase())).toBe(true);
    expect(passwordComune("il gatto dorme sul divano rosso")).toBe(false);
  });
});

describe("controllaPassword", () => {
  it("accetta una frase lunga che non dice niente di chi la usa", () => {
    expect(controllaPassword("il gatto dorme sul divano rosso", PERSONA)).toBeNull();
    expect(controllaPassword("Cavolo Verde", PERSONA)).toBeNull();
  });

  it("rifiuta le password più usate, scritte in qualunque modo", () => {
    for (const password of ["qwerty123456", "Qwerty123456", "1Q2W3E4R5T6Y", elenco[500] as string]) {
      expect(controllaPassword(password, PERSONA)).toMatch(/tra le più usate/);
    }
  });

  it("vuole almeno 12 caratteri, contati come li vede una persona", () => {
    expect(controllaPassword("cavolo vrde", PERSONA)).toBe("La password deve avere almeno 12 caratteri.");
    // 11 emoji sono 22 unità per JavaScript ma 11 caratteri: troppo corta.
    expect(controllaPassword("🙂🙃".repeat(5) + "🙂", PERSONA)).toBe("La password deve avere almeno 12 caratteri.");
    expect(controllaPassword("🙂🙃".repeat(6), PERSONA)).toBeNull();
  });

  it("accetta fino a 72 byte e oltre lo dice, con il perché degli accenti", () => {
    expect(controllaPassword("abcdefgh".repeat(9), PERSONA)).toBeNull();
    expect(controllaPassword(`${"abcdefgh".repeat(9)}i`, PERSONA)).toMatch(/troppo lunga: .*al massimo 72 caratteri.*accentate/);
    // 36 lettere accentate sono 72 byte; con una lettera in più (37 caratteri) si supera il limite.
    expect(controllaPassword("àè".repeat(18), PERSONA)).toBeNull();
    expect(controllaPassword(`${"àè".repeat(18)}a`, PERSONA)).toMatch(/troppo lunga/);
    // Le password lunghe 64 caratteri senza accenti passano (ASVS V6.2.9).
    expect(controllaPassword("una frase lunga lunga, con virgole e spazi, per arrivare a 64 c.", PERSONA)).toBeNull();
  });

  it("rifiuta un solo carattere ripetuto", () => {
    expect(controllaPassword("x".repeat(20), PERSONA)).toBe("La password non può essere un solo carattere ripetuto.");
    expect(controllaPassword("🙂".repeat(12), PERSONA)).toBe("La password non può essere un solo carattere ripetuto.");
  });

  it("rifiuta le parole dell'azienda e del gestionale, anche con maiuscole e accenti", () => {
    for (const password of ["Ragoni Group 2026 sole", "ragonigroup.com/sicura", "il mio GESTIONALE preferito", "RenovationTime2026!", "ràgoni è casa mia"]) {
      expect(controllaPassword(password, PERSONA)).toMatch(/nome dell'azienda o del gestionale/);
    }
  });

  it("rifiuta il nome e il cognome della persona, anche senza accenti o in maiuscolo", () => {
    const niccolo = { email: "nf@esempio.test", nome: "Niccolò Inventatissimo" };
    expect(controllaPassword("niccolo e il mare blu", niccolo)).toBe("La password non può contenere il tuo nome o il tuo cognome.");
    expect(controllaPassword("NICCOLÒ ama il mare d'inverno", niccolo)).toMatch(/nome o il tuo cognome/);
    expect(controllaPassword("sono inventatissimo da sempre", niccolo)).toMatch(/nome o il tuo cognome/);
    // Senza il nome il controllo non c'è.
    expect(controllaPassword("niccolo e il mare blu", { email: niccolo.email })).toBeNull();
    expect(controllaPassword("niccolo e il mare blu", { email: niccolo.email, nome: null })).toBeNull();
  });

  it("lascia passare particelle e nomi di tre lettere, che stanno dentro troppe parole", () => {
    const maria = { email: "mf@esempio.test", nome: "Maria Della Finta" };
    expect(controllaPassword("la casa della nonna 1977", maria)).toBeNull();
    expect(controllaPassword("una finta casa sul mare", maria)).toMatch(/nome o il tuo cognome/);
    const ugo = { email: "ub@esempio.test", nome: "Ugo D'Inventati" };
    expect(controllaPassword("ugolino e la torre di pisa", ugo)).toBeNull();
    expect(controllaPassword("gli inventati del borgo", ugo)).toMatch(/nome o il tuo cognome/);
  });

  it("rifiuta la parte dell'email prima della chiocciola, intera o a pezzi", () => {
    const persona = { email: "mario.verdolino85@esempio.test" };
    expect(controllaPassword("mario.verdolino85 per sempre", persona)).toBe("La password non può contenere la tua email.");
    expect(controllaPassword("verdolino come i prati", persona)).toBe("La password non può contenere la tua email.");
    expect(controllaPassword("MARIO e la sua bicicletta", persona)).toBe("La password non può contenere la tua email.");
    // Un'email cortissima non vieta niente.
    expect(controllaPassword("ab è una sigla qualunque", { email: "ab@esempio.test" })).toBeNull();
  });
});
