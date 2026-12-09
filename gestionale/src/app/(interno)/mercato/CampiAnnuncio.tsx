// I campi della Pipeline e del contatto, uguali nel modulo «Nuovo annuncio» e nella modifica
// dalla scheda. Componenti senza stato: li usano i moduli client (useActionState) che passano
// valori ed errori tornati dal server.
import { AreaTesto, Campo, CampoData, CampoImporto, Casella, GrigliaCampi, Gruppo, Scelta, Selezione, type Opzione } from "@/ui";
import { idCampo } from "../_parti/valori";
import { CATEGORIE, NOMI_CATEGORIE, NOMI_STATI, NOMI_STRUTTURE, STATI_VIVI, STRUTTURE } from "./valori";
import stili from "./moduli.module.css";

interface CampiProps {
  valori: Readonly<Record<string, string>>;
  errori: Readonly<Record<string, string>>;
}

const OPZIONI_STRUTTURE: Opzione[] = STRUTTURE.map((s) => ({ valore: s, etichetta: NOMI_STRUTTURE[s] }));
const OPZIONI_STATI: Opzione[] = STATI_VIVI.map((s) => ({ valore: s, etichetta: NOMI_STATI[s] }));
const OPZIONI_CATEGORIE: Opzione[] = CATEGORIE.map((c) => ({ valore: c, etichetta: NOMI_CATEGORIE[c] }));

export function CampiPipeline({ valori, errori, conStato }: CampiProps & { conStato: boolean }) {
  return (
    <Gruppo legenda="Pipeline" descrizione="Prezzo, a che punto siamo e la prossima cosa da fare.">
      <GrigliaCampi>
        <CampoImporto
          id={idCampo("prezzoRichiesto")}
          etichetta="Prezzo richiesto"
          nome="prezzoRichiesto"
          larghezza="terzo"
          decimali={false}
          defaultValue={valori.prezzoRichiesto}
          errore={errori.prezzoRichiesto}
          placeholder="250.000"
          facoltativo
        />
        {conStato ? (
          <Selezione
            id={idCampo("stato")}
            etichetta="Stato"
            nome="stato"
            larghezza="terzo"
            opzioni={OPZIONI_STATI}
            defaultValue={valori.stato ?? "da_chiamare"}
            errore={errori.stato}
            aiuto="Per archiviare c'è il comando «Archivia», che chiede il motivo."
          />
        ) : null}
        <Selezione
          id={idCampo("categoria")}
          etichetta="Categoria"
          nome="categoria"
          larghezza="terzo"
          vuota="Nessuna"
          opzioni={OPZIONI_CATEGORIE}
          defaultValue={valori.categoria ?? ""}
          errore={errori.categoria}
          facoltativo
        />
        <div id={idCampo("struttura")} className={stili.ancora}>
          <Scelta
            legenda="Struttura"
            nome="struttura"
            opzioni={OPZIONI_STRUTTURE}
            valore={valori.struttura ?? "da_decidere"}
            errore={errori.struttura}
            inRiga
            obbligatorio
          />
        </div>
        <Campo
          id={idCampo("prossimaMossa")}
          etichetta="Prossima mossa"
          nome="prossimaMossa"
          larghezza="due-terzi"
          defaultValue={valori.prossimaMossa}
          errore={errori.prossimaMossa}
          maxLength={300}
          placeholder="Es. chiamare l'agenzia per la visita"
          facoltativo
        />
        <CampoData id={idCampo("quando")} etichetta="Quando" nome="quando" defaultValue={valori.quando} errore={errori.quando} facoltativo />
        <Campo
          id={idCampo("fonte")}
          etichetta="Fonte"
          nome="fonte"
          larghezza="meta"
          defaultValue={valori.fonte}
          errore={errori.fonte}
          maxLength={80}
          aiuto="Portale, agenzia o passaparola."
          facoltativo
        />
      </GrigliaCampi>
    </Gruppo>
  );
}

export function CampiContatto({ valori, errori, contatti }: CampiProps & { contatti: readonly Opzione[] }) {
  return (
    <Gruppo legenda="Contatto" descrizione="Chi chiamare: un agente o il proprietario. Scegli dalla rubrica oppure scrivi un contatto nuovo.">
      <GrigliaCampi>
        <Selezione
          id={idCampo("contattoId")}
          etichetta="Contatto in rubrica"
          nome="contattoId"
          vuota="Nessuno, oppure contatto nuovo qui sotto"
          opzioni={contatti}
          defaultValue={valori.contattoId ?? ""}
          errore={errori.contattoId}
          facoltativo
        />
        <p className={stili.oppure}>
          Oppure un contatto nuovo. Se è già in rubrica si usa quello, e il messaggio dopo il salvataggio lo dice: stessa email, stesso
          telefono, o stesso nome senza recapiti diversi.
        </p>
        <Campo
          id={idCampo("contattoNome")}
          etichetta="Nome"
          nome="contattoNome"
          larghezza="meta"
          defaultValue={valori.contattoNome}
          errore={errori.contattoNome}
          maxLength={160}
          autoComplete="off"
          facoltativo
        />
        <Campo
          id={idCampo("contattoTelefono")}
          etichetta="Telefono"
          nome="contattoTelefono"
          tipo="tel"
          larghezza="quarto"
          defaultValue={valori.contattoTelefono}
          errore={errori.contattoTelefono}
          maxLength={40}
          autoComplete="off"
          facoltativo
        />
        <Campo
          id={idCampo("contattoEmail")}
          etichetta="Email"
          nome="contattoEmail"
          tipo="email"
          larghezza="quarto"
          defaultValue={valori.contattoEmail}
          errore={errori.contattoEmail}
          autoComplete="off"
          facoltativo
        />
        <Casella
          id={idCampo("contattoPrivato")}
          etichetta="È il proprietario, non un'agenzia"
          nome="contattoPrivato"
          defaultChecked={valori.contattoPrivato === "1"}
        />
      </GrigliaCampi>
    </Gruppo>
  );
}

export function CampoNoteMie({ valori, errori }: CampiProps) {
  return (
    <Gruppo legenda="Note mie" descrizione="Le scrive solo l'amministratore. Claude e le automazioni scrivono nelle Note AI.">
      <AreaTesto
        id={idCampo("noteMie")}
        etichetta="Note mie"
        nome="noteMie"
        righe={4}
        defaultValue={valori.noteMie}
        errore={errori.noteMie}
        maxLength={8000}
        facoltativo
      />
    </Gruppo>
  );
}
