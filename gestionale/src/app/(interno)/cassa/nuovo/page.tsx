// Nuovo movimento. Dall'indirizzo arrivano le scelte già fatte: il salvadanaio (dal libro cassa o
// dall'elenco filtrato), tipo e data («Salva e registra un altro»), oppure la riga della banca da
// cui nasce il movimento («Crea movimento» in un estratto conto): allora data, importo, tipo e
// descrizione sono quelli della banca, e dopo il salvataggio la riga si abbina.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { oggi, opzioniMovimento } from "@/server/moduli/cassa";
import { rigaEstratto } from "@/server/moduli/estratti";
import { Avviso, Data, Importo, IntestazionePagina, parametro, parametroTra, Pulsante, Vuoto, type Briciola, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { ModuloMovimento } from "../_parti/ModuloMovimento";
import { NOMI_STATI_RIGA, dataDaFiltro, eUuid, ritornoCassa, TIPI_MOVIMENTO, valoriDaRiga } from "../valori";
import stili from "../cassa.module.css";

export const metadata: Metadata = { title: "Nuovo movimento" };

export default async function PaginaNuovoMovimento({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const idRiga = parametro(parametri, "riga");
  const [opzioni, riga] = await Promise.all([opzioniMovimento(utente), eUuid(idRiga) ? rigaEstratto(utente, idRiga) : null]);

  const torna = ritornoCassa(parametro(parametri, "torna"), "") || undefined;
  const idSalvadanaio = parametro(parametri, "salvadanaio");
  const salvadanaio = opzioni.salvadanai.find((s) => s.id === idSalvadanaio && s.attivo);
  // Una riga già abbinata o ignorata non fa nascere un movimento: lo si dice, e il modulo resta libero.
  const daAbbinare = riga?.stato === "da_abbinare" ? riga : null;
  const dallaBanca = daAbbinare ? valoriDaRiga(daAbbinare) : null;
  const annulla = torna ?? (riga ? `/cassa/estratti/${riga.estratto_id}` : salvadanaio ? `/cassa/salvadanai/${salvadanaio.id}` : "/cassa");

  const briciole: Briciola[] = [{ etichetta: "Cassa", href: "/cassa" }];
  if (riga) briciole.push({ etichetta: "Estratti conto", href: "/cassa/estratti" }, { etichetta: riga.nome_file, href: `/cassa/estratti/${riga.estratto_id}` });

  return (
    <>
      <IntestazionePagina briciole={briciole} titolo="Nuovo movimento" />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {opzioni.salvadanai.some((s) => s.attivo) ? (
          <>
            {daAbbinare ? (
              <Avviso tipo="info" titolo="Dalla riga della banca">
                <Data valore={daAbbinare.data} /> · {daAbbinare.descrizione} ·{" "}
                <Importo valore={daAbbinare.importo} segno tono={daAbbinare.importo > 0 ? "positivo" : "negativo"} conSegno={false} />. Scegli il
                salvadanaio e controlla il tipo: dopo il salvataggio la riga si abbina a questo movimento.
              </Avviso>
            ) : null}
            {riga && !daAbbinare ? (
              <Avviso tipo="attenzione" titolo={`Questa riga della banca è «${NOMI_STATI_RIGA[riga.stato].toLowerCase()}»`}>
                Il movimento che registri qui non si abbina a nessuna riga. Per abbinarla, prima rimettila da abbinare nell&apos;estratto.
              </Avviso>
            ) : null}
            <ModuloMovimento
              salvadanai={opzioni.salvadanai}
              persone={opzioni.persone}
              iniziali={{
                data: dallaBanca?.data ?? dataDaFiltro(parametro(parametri, "data")) ?? oggi(),
                tipo: dallaBanca?.tipo ?? parametroTra(parametri, "tipo", TIPI_MOVIMENTO) ?? "",
                salvadanaio: salvadanaio?.id ?? "",
                verso: "",
                voce: "",
                persona: "",
                descrizione: dallaBanca?.descrizione ?? "",
                importo: dallaBanca?.importo ?? "",
                pagamento: "banca",
                note: "",
              }}
              riga={daAbbinare?.id}
              torna={torna}
              annulla={annulla}
            />
          </>
        ) : (
          <Vuoto
            titolo="Prima serve un salvadanaio"
            azione={
              <Pulsante href="/cassa/salvadanai/nuovo" icona="piu">
                Crea un salvadanaio
              </Pulsante>
            }
          >
            Ogni movimento sta in un salvadanaio: di un socio o investitore, o di un&apos;operazione.
          </Vuoto>
        )}
      </div>
    </>
  );
}
