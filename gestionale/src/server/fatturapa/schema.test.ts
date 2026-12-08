import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { caricaSchema } from "./valida";

// Gli schemi in schema/ devono essere byte per byte quelli descritti nel LEGGIMI: chi li sostituisce
// aggiorna anche le impronte, e questa prova lo ricorda.

const CARTELLA = fileURLToPath(new URL("./schema", import.meta.url));
const LEGGIMI = fs.readFileSync(path.join(CARTELLA, "LEGGIMI.md"), "utf8");
const SCHEMI = fs.readdirSync(CARTELLA).filter((nome) => nome.endsWith(".xsd"));

describe("schema ufficiale FatturaPA in schema/", () => {
  it("c'è un solo schema FPR12 e accanto lo schema della firma (xmldsig)", () => {
    expect(SCHEMI.filter((nome) => /^Schema_VFPR12.*\.xsd$/i.test(nome))).toHaveLength(1);
    expect(SCHEMI).toContain("xmldsig-core-schema.xsd");
  });

  it.each(SCHEMI)("%s ha l'impronta SHA-256 scritta nel LEGGIMI", (nome) => {
    const impronta = createHash("sha256").update(fs.readFileSync(path.join(CARTELLA, nome))).digest("hex");
    expect(LEGGIMI).toContain(nome);
    expect(LEGGIMI).toContain(impronta);
  });

  it("la versione dello schema è quella scritta nel LEGGIMI", () => {
    const versione = caricaSchema(CARTELLA)?.versione;
    expect(versione).toMatch(/^1\.2\.\d+$/);
    expect(LEGGIMI).toContain(`**Versione:** schema ${versione}`);
  });
});
