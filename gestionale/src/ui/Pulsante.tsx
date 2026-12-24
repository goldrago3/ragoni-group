// Pulsanti: principale (inchiostro pieno, uno per schermata), secondario (bianco con il bordo),
// filo (senza fondo, per i comandi di contorno), pericolo (rosso, per cancellare). Con `href` è un
// collegamento (next/link), altrimenti un <button>. Il nome dice che cosa succede: «Salva
// immobile», non «Invia».
import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { Icona, type NomeIcona } from "./icone";
import stili from "./Pulsante.module.css";

export type VariantePulsante = "principale" | "secondario" | "filo" | "pericolo";
export type DimensionePulsante = "normale" | "piccolo";

interface Comuni {
  variante?: VariantePulsante;
  dimensione?: DimensionePulsante;
  icona?: NomeIcona;
  /** true = l'icona va dopo il testo. */
  iconaDopo?: boolean;
  /** Occupa tutta la larghezza (sul telefono, nelle barre in basso). */
  pieno?: boolean;
  className?: string;
  children: ReactNode;
}

export type PulsanteLinkProps = Comuni &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof Comuni | "href" | "style"> & {
    href: string;
    prefetch?: boolean;
  };

export type PulsanteBottoneProps = Comuni &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof Comuni | "style"> & {
    href?: undefined;
  };

export type PulsanteProps = PulsanteLinkProps | PulsanteBottoneProps;

function eLink(props: PulsanteProps): props is PulsanteLinkProps {
  return typeof props.href === "string";
}

function Contenuto({ icona, iconaDopo, dimensione, children }: Pick<Comuni, "icona" | "iconaDopo" | "dimensione" | "children">) {
  const disegno = icona ? <Icona nome={icona} dimensione={dimensione === "piccolo" ? 16 : 18} /> : null;
  return (
    <>
      {iconaDopo ? null : disegno}
      <span>{children}</span>
      {iconaDopo ? disegno : null}
    </>
  );
}

export function Pulsante(props: PulsanteProps) {
  if (eLink(props)) {
    const { variante = "principale", dimensione = "normale", icona, iconaDopo, pieno, className, children, href, ...attributi } = props;
    return (
      <Link
        href={href}
        className={className ? `${stili.pulsante} ${className}` : stili.pulsante}
        data-variante={variante}
        data-dimensione={dimensione}
        data-pieno={pieno ? "" : undefined}
        {...attributi}
      >
        <Contenuto icona={icona} iconaDopo={iconaDopo} dimensione={dimensione}>
          {children}
        </Contenuto>
      </Link>
    );
  }
  const { variante = "principale", dimensione = "normale", icona, iconaDopo, pieno, className, children, type = "button", ...attributi } = props;
  return (
    <button
      type={type}
      className={className ? `${stili.pulsante} ${className}` : stili.pulsante}
      data-variante={variante}
      data-dimensione={dimensione}
      data-pieno={pieno ? "" : undefined}
      {...attributi}
    >
      <Contenuto icona={icona} iconaDopo={iconaDopo} dimensione={dimensione}>
        {children}
      </Contenuto>
    </button>
  );
}
