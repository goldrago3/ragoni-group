import { describe, expect, it } from "vitest";
import { estensioneCoerente, nomeFileSicuro, riconosciTipo } from "./riconosci";

const byte = (...valori: number[]) => new Uint8Array(valori);
const testo = (valore: string) => new TextEncoder().encode(valore);

describe("riconoscimento del tipo dal contenuto", () => {
  it("riconosce PDF, immagini e documenti Office", () => {
    expect(riconosciTipo(testo("%PDF-1.7\n..."), "x.pdf")).toBe("application/pdf");
    expect(riconosciTipo(byte(0xff, 0xd8, 0xff, 0xe0, 0, 0), "x.jpg")).toBe("image/jpeg");
    expect(riconosciTipo(byte(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0), "x.png")).toBe("image/png");
    expect(riconosciTipo(testo("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "), "x.webp")).toBe("image/webp");
    expect(riconosciTipo(testo("\u0000\u0000\u0000\u0018ftypheic\u0000\u0000"), "x.heic")).toBe("image/heic");
    expect(riconosciTipo(testo("PK\u0003\u0004....word/document.xml"), "x.docx")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(riconosciTipo(testo("PK\u0003\u0004....xl/workbook.xml"), "x.xlsx")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  });

  it("riconosce testo, CSV e XML", () => {
    expect(riconosciTipo(testo("\uFEFF<?xml version=\"1.0\"?><a/>"), "f.xml")).toBe("application/xml");
    expect(riconosciTipo(testo("data;descrizione;importo\n01/12/2026;Bonifico;100,00\n"), "estratto.csv")).toBe("text/csv");
    expect(riconosciTipo(testo("appunti del sopralluogo"), "note.txt")).toBe("text/plain");
  });

  it("rifiuta eseguibili, archivi qualsiasi e contenuti binari sconosciuti", () => {
    expect(riconosciTipo(testo("MZ\u0090\u0000\u0003"), "programma.pdf")).toBeNull();
    expect(riconosciTipo(testo("PK\u0003\u0004 qualcosa"), "archivio.zip")).toBeNull();
    expect(riconosciTipo(byte(0, 1, 2, 3, 4), "dati.bin")).toBeNull();
    expect(riconosciTipo(new Uint8Array(0), "vuoto.txt")).toBeNull();
  });

  it("il nome deve essere coerente con il contenuto", () => {
    expect(estensioneCoerente("perizia.PDF", "application/pdf")).toBe(true);
    expect(estensioneCoerente("foto.jpg", "application/pdf")).toBe(false);
    expect(estensioneCoerente("estratto.csv", "text/plain")).toBe(true);
  });
});

describe("nomi di file", () => {
  it("toglie percorsi, caratteri di controllo e simboli", () => {
    expect(nomeFileSicuro("../../etc/passwd")).toBe("passwd");
    expect(nomeFileSicuro("C:\\Documenti\\perizia lotto 2.pdf")).toBe("perizia lotto 2.pdf");
    expect(nomeFileSicuro("fattura<script>.pdf")).toBe("fattura_script_.pdf");
    expect(nomeFileSicuro("  .nascosto.pdf  ")).toBe("nascosto.pdf");
    expect(nomeFileSicuro("planimetria-città.pdf")).toBe("planimetria-città.pdf");
    expect(nomeFileSicuro("")).toBe("file");
  });

  it("accorcia i nomi lunghi tenendo l'estensione", () => {
    const lungo = nomeFileSicuro(`${"a".repeat(300)}.pdf`);
    expect(lungo.length).toBe(120);
    expect(lungo.endsWith(".pdf")).toBe(true);
  });
});
