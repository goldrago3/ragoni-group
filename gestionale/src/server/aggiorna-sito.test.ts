import { beforeEach, describe, expect, it, vi } from "vitest";
import { aggiornaSito, fraseAggiornaSito } from "./aggiorna-sito";

const finto = vi.hoisted(() => ({ hook: undefined as string | undefined, demo: false }));
vi.mock("./ambiente", () => ({ ambiente: () => ({ NODE_ENV: "test", SITO_DEPLOY_HOOK: finto.hook }), modalitaDemo: () => finto.demo }));

beforeEach(() => {
  finto.hook = undefined;
  finto.demo = false;
});

describe("aggiornaSito", () => {
  it("senza Deploy Hook (o in modalità dimostrativa) non chiama nessuno", async () => {
    const chiama = vi.fn<typeof fetch>();
    expect(await aggiornaSito(chiama)).toBe("non_configurato");
    finto.hook = "https://api.vercel.com/v1/integrations/deploy/prj/abc";
    finto.demo = true;
    expect(await aggiornaSito(chiama)).toBe("non_configurato");
    expect(chiama).not.toHaveBeenCalled();
  });

  it("una POST senza dati al Deploy Hook; risposta sbagliata o rete giù = errore", async () => {
    finto.hook = "https://api.vercel.com/v1/integrations/deploy/prj/abc";
    const chiama = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("{}", { status: 201 })).mockResolvedValueOnce(new Response("", { status: 500 })).mockRejectedValueOnce(new Error("rete"));
    expect(await aggiornaSito(chiama)).toBe("avviato");
    expect(chiama.mock.calls[0]?.[0]).toBe(finto.hook);
    expect(chiama.mock.calls[0]?.[1]).toMatchObject({ method: "POST" });
    expect(chiama.mock.calls[0]?.[1]?.body).toBeUndefined();
    expect(await aggiornaSito(chiama)).toBe("errore");
    expect(await aggiornaSito(chiama)).toBe("errore");
    expect(fraseAggiornaSito("avviato")).toContain("qualche minuto");
  });
});
