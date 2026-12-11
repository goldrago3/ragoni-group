// Nuova offerta Renovation: il cliente (già scelto se si arriva dalla sua scheda), le voci del
// listino in vigore oggi con il loro prezzo e la base del calcolo. Le righe con gli importi le
// scrive il server, con il listino in vigore alla data dell'offerta.
import type { Metadata } from "next";
import { aggiungiMesi } from "@/conti";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { clientiPerOfferta, preparaOfferta } from "@/server/moduli/renovation";
import { IntestazionePagina, parametro, Pulsante, Vuoto, type GruppoOpzioni, type Opzione, type Parametri } from "@/ui";
import { vociDaOffrire } from "../../_lib/conti";
import { AvvisoEsempio } from "../../parti";
import { eUuid, FASI_CLIENTE, NOMI_STATI_CLIENTE, testoImporto } from "../../valori";
import { ModuloNuovaOfferta } from "../ModuloNuovaOfferta";
import stili from "../../renovation.module.css";

export const metadata: Metadata = { title: "Nuova offerta Renovation" };

export default async function PaginaNuovaOfferta({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const sp = await searchParams;
  const clienti = await clientiPerOfferta(utente);
  const richiesto = parametro(sp, "cliente");
  const scelto = eUuid(richiesto) ? (clienti.find((c) => c.id === richiesto) ?? null) : null;
  const { renovation, esempio } = await preparaOfferta(utente);
  const annulla = scelto ? `/renovation/clienti/${scelto.id}` : "/renovation/offerte";

  const chiusi: readonly string[] = FASI_CLIENTE.chiusi;
  const opzione = (c: (typeof clienti)[number]): Opzione => ({ valore: c.id, etichetta: `${c.nome} (${NOMI_STATI_CLIENTE[c.stato].toLowerCase()})` });
  const aperti = clienti.filter((c) => !chiusi.includes(c.stato)).map(opzione);
  const finiti = clienti.filter((c) => chiusi.includes(c.stato)).map(opzione);
  const gruppi: GruppoOpzioni[] = [
    ...(aperti.length > 0 ? [{ gruppo: "In trattativa o con incarico", opzioni: aperti }] : []),
    ...(finiti.length > 0 ? [{ gruppo: "Conclusi o persi", opzioni: finiti }] : []),
  ];
  const oggi = dataIso(adesso());

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Offerte Renovation", href: "/renovation/offerte" },
          ...(scelto ? [{ etichetta: scelto.nome, href: `/renovation/clienti/${scelto.id}` }] : []),
        ]}
        titolo="Nuova offerta"
        sottotitolo="Scegli le voci del listino: gli importi li calcola il gestionale, con i prezzi in vigore alla data dell'offerta."
      />
      <div className={stili.pagina}>
        <AvvisoEsempio gruppi={esempio} />
        {clienti.length === 0 ? (
          <Vuoto
            titolo="Ancora nessun cliente"
            azione={
              <Pulsante href="/renovation/clienti/nuovo" icona="piu">
                Nuovo cliente
              </Pulsante>
            }
          >
            Un&apos;offerta è sempre per un cliente: prima registralo, poi torna qui.
          </Vuoto>
        ) : (
          <ModuloNuovaOfferta
            clienti={gruppi}
            voci={vociDaOffrire(renovation)}
            iniziali={{
              clienteId: scelto?.id ?? "",
              data: oggi,
              validaFino: aggiungiMesi(oggi, 1),
              budgetLavori: testoImporto(scelto?.budget),
            }}
            annulla={annulla}
          />
        )}
      </div>
    </>
  );
}
