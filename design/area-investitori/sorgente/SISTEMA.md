<!-- Documento di lavoro (in inglese) per chi genera le pagine del prototipo. La versione per il gestionale confluisce in SPEC.md §2 e §5. -->

# SISTEMA: the visual system of the new front end ("La linea di oggi")

This is the law for every screen of the investor area, the sign-in pages and the Ragoni Renovation client area. Where it fixes a value, use it; where it gives a range or a principle, decide within it and stay consistent with what is already built. If something here is wrong in practice, follow it anyway and report it.

## 1. The chosen direction and why

Three directions were built for the Panoramica and judged by three independent judges (visual craft; the investor's understanding and trust; the system across 23 screens):

- A «Cronoprogramma / La linea di oggi»: ${SP}/esplorazione/A/panoramica.html (screenshots piega.png, desktop.png, iphone.png, iphone-piega.png in the same folder). WINNER.
- C «Atelier»: ${SP}/esplorazione/C/ (photo-led; the warmest and most legible; grafts below).
- B «Strumento»: ${SP}/esplorazione/B/ (precision instrument; grafts below).

(${SP} = /tmp/claude-0/-home-user/998c0a86-1465-5b30-8929-1f5951059a89/scratchpad.)

A wins because it is the only one that reads as a piece of software made for this company and not as a website or a template, and because it turns the honesty rules into the structure of the page instead of labels: one line called **Oggi** divides what happened (on white) from what is estimated (on carta), everywhere. It needs the corrections and grafts listed below; they are not optional.

## 2. The idea in one sentence

**Where there is a future, there is a line called Oggi: before it, on white, the facts; after it, on carta, the estimates, always as two values, the worst case and the target, with the same weight.**

- On desktop the Oggi line is a 2 px black vertical rule. On the Panoramica it is the boundary between the two columns of the page AND the position of today on the shared time axis of the cronoprogramma (A's trick: the left column width equals the x of today on the time scale). Everything to its right, from the top strip to the footer, is carta.
- On the phone the line becomes horizontal: after the facts, a full-width carta band opens with the sentence «Da oggi in avanti sono stime: ogni cifra ha due valori, lo scenario peggiore e il target.» and the estimates follow on carta.
- Screens with no estimate (Movimenti, Documenti, Profilo, Avvisi, sign-in) have no carta and no Oggi line. Screens with estimates (Panoramica, Le mie operazioni, the operation detail, the client's Il cantiere) use the same split, at page level or inside each row.

## 3. Tokens

### 3.1 Colour (light, the default)
| Token | Value | Use |
| --- | --- | --- |
| --inchiostro | #000000 | text, done phases, the Oggi line, the current navigation item (black block), primary button, focus ring |
| --fondo | #ffffff | ground of everything realised; app background |
| --grafite | #5c5c5c | secondary text (6.7:1 on white, 6.0:1 on carta) |
| --fumo | #8a8a8a | borders of controls, ticks, empty states of glyphs (>= 3:1 on white for UI parts). Never text |
| --filo | #d6d6d6 | hairlines between rows, chart grid. Never text, never the only carrier of information |
| --carta | #f3f3f1 | ONLY the ground of estimates (and the future side of the Oggi line) |
| --tratteggio | repeating-linear-gradient(-45deg, ink 0 1px, transparent 1px 5px) | the span of an estimate (hard stops only) |

No other hue, no translucent veils (no rgba overlays), no shadows, no radius, no gradients except the hard-stop hatching.

### 3.2 Colour (dark: `prefers-color-scheme: dark`, automatic)
The same system inverted through tokens only: --fondo #000000, --inchiostro #ffffff, --grafite #a3a3a3, --fumo #6e6e6e, --filo #2a2a2a, --carta #161615 (clearly distinct from the black ground, still neutral), hatching in white. Every contrast must pass AA (text 4.5:1, UI and graphics 3:1) in both themes. The black blocks of the light theme (current nav item, primary button, «Oggi» tag, counters) become white blocks with black text. Photos stay greyscale and are not inverted.

### 3.3 Type
- **Bodoni Moda** only for: the opening statement (h1 of the Panoramica and of the client area), page titles, section titles, place names, and figures (money, dates as estimates in tables when they are the value). Never below 18 px. Weight 500. Set `font-variation-settings: "opsz" N` explicitly per size so that hairlines survive at 1x (A's values are a good start: opsz 24 for figures between 24 and 40 px; do not let opsz run to 96 on big figures).
- **"Euro Ragoni"** (graft from C): an @font-face named "Euro Ragoni" with `unicode-range: U+20AC`, source the Hanken Grotesk woff2, weight 300, `size-adjust: 86%`, put first in the Bodoni stack. The € of Bodoni reads as «C» at display sizes; this keeps money legible. Tune size-adjust and weight by eye at every figure size.
- **Hanken Grotesk** for everything else: interface, labels, body, tables (figures in tables are Hanken, tabular).
- `font-variant-numeric: tabular-nums lining-nums` everywhere (Bodoni has tnum: use it).
- A small scale, used consistently (decide exact values, max 5 Bodoni sizes and 5 Hanken sizes, no half pixels): Bodoni: statement (clamp around 34-56 px), page title (around 32-40), section title (around 24-28), key figure (around 28-32), place name / small figure (18-22). Hanken: 18 (lead text), 16 (body), 14 (interface, table text), 13 (secondary), 12 (the smallest: tab labels, axis labels; nothing essential smaller). On the phone, essential text is at least 13 px and tab labels at least 12 px.
- Sentence case everywhere; the wordmark RAGONI GROUP is the only spaced capitals.

### 3.4 Space, grid, lines
- 4 px base unit; spacing steps 4, 8, 12, 16, 24, 32, 48, 64, 96.
- Desktop content on a 12-column grid inside the main area; page side margin 40 px (24 on tablet, 16 on phone).
- Lines: 1 px --filo between rows; 1 px --inchiostro above a ledger or a table header; 2 px --inchiostro for the Oggi line and the current tab indicator. Lines separate data; never frame things for decoration (no boxed KPI cards).
- Breakpoints: phone < 700, tablet 700-1179, desktop >= 1180 (sidebar). Check 320, 390, 768, 1024, 1280x800, 1366x768, 1440x900, 1920.

### 3.5 Motion
- Only to show what changed: hover and focus transitions 120-160 ms; details opening; the estimate lanes of the cronoprogramma may draw out from Oggi once on load (<= 600 ms).
- Figures, estimate notes and labels are never animated and are complete from the first frame.
- Everything off under `prefers-reduced-motion: reduce`.

## 4. The shell

### 4.1 Desktop (>= 1180 px)
- **White sidebar** 240 px, full height, sticky, 1 px --filo rule on its right (judges: the black sidebar of A competes with the statement and empties the meaning of black; black is reserved for facts and the current state). From the top: the wordmark RAGONI GROUP with «Area riservata» under it (or «Ragoni Renovation» in the client area); the destinations with 20 px line icons: Panoramica; Le mie operazioni, with the operations nested under it (name + the 5-step glyph, each a link to its detail); Movimenti; Documenti; Avvisi with the unread counter; Profilo e sicurezza. The current item is a black block with white text (aria-current="page"; aria-current="true" on the parent when on a child page). At the bottom: the person (initials in a 32 px square, name, email), the language switch as a segmented control «Italiano | English» (each in its own language, with lang and hreflang, the current one filled), and «Esci».
- **Top strip** (56 px, sticky): page title and «Dati aggiornati al 7 dicembre 2026, 08:30» with a small square marker. On screens with an Oggi line, the part of the strip above the carta column is carta and holds the legend: the Stima chip and «Da oggi in avanti ogni cifra ha due valori: scenario peggiore e target.»
- The footer line «Hai un dubbio sui numeri? Scrivici» and «Ragoni Group, Cagliari. Privacy» stays at the bottom of the main area.

### 4.2 Phone and tablet (< 1180 px)
- **Top bar** (white, sticky, 56 px, 1 px --filo bottom rule): the wordmark (and the area name under it, small) on the left; on the right the account button: the initials in a black square (white text, centred, 44 px target) that opens the **account sheet** (details/summary): a solid white sheet under the top bar with a 1 px black bottom rule, no translucent veil: name and email, Profilo e sicurezza, the language segmented control, Esci.
- **Tab bar** (white, fixed at the bottom, 1 px --filo top rule, safe-area padding): five tabs with icon and label: Panoramica, Operazioni, Movimenti, Documenti, Avvisi (with counter). Labels at least 12 px. The current tab: black label and icon plus a 2 px black indicator at the top edge of the tab. This replaces SPEC 5.1 «niente barra di schede» (decided: all three directions and all judges agree it is easier to find for a 55-year-old than a menu).
- The client area uses the same pattern with its two items (Il cantiere, Pagamenti e documenti) in the tab bar.
- Main content leaves room for the tab bar (padding-bottom = tab bar height + safe area + 24 px).

### 4.3 Sign-in shell
Same tokens and wordmark, no navigation. Desktop: the form in a calm column on white; the staircase photograph (greyscale) in a column on the right, full height. Phone: no photograph, full-width fields, primary button at the bottom of the form. A step indicator for the three-step first access uses the same 5-step-glyph language (3 steps).

## 5. Components (one vocabulary for all screens)

- **Stima chip**: 1 px ink frame, 12 px Hanken 500, a 9 px hatched square before the word «Stima». Every estimate block carries one.
- **Scenario pair** (scenari): two cells, «Scenario peggiore» first (left, or above when stacked), «Target» second, same size and weight, each preceded by the **segno** glyph (two short lanes, the scenario's lane hatched: A's legend). Optional line under each value (a date, a note). When stacked because the container is narrow, the two values must stay aligned on the same baseline grid; never let one label wrap and push its value lower than the other (check at 1180-1366 px).
- **Addendi**: under each scenario value, the per-operation parts (Quartu 2.800 | 2.800; Sassari 1.200 | 6.300), visible, not inside a details.
- **Estimate panel**: carta ground, title + Stima chip, scenario pair, short explanation; when the two values coincide, the sentence that says why («fissati dal contratto»). Never a single future value without the pair, never on white.
- **Forbice** (range on a scale, graft from C): a horizontal scale with a hatched band between worst case and target, 2 px end marks. The scale is computed (0 to the first round value above the largest value shown) and labelled at both ends. For a value fixed by contract, no band: one mark and the sentence. For a closed operation: the band of the estimate made at the start on carta and, directly below on white, the mark «Realizzato 9.840 €» attached to the same scale, plus the sentence «tra lo scenario peggiore e il target, in 13 mesi: uno in più del target».
- **5-step glyph**: five small squares (done filled, current half-filled, future empty, at least 8 px each), used next to every operation (sidebar, lists, rows, detail). It has a text equivalent for screen readers.
- **Ledger** (registro, graft from C, replaces A's boxed «cartiglio»): label and grey note on the left, figure on the right in Bodoni, 1 px ink line on top and 1 px filo between rows. For the four key figures of the Panoramica on desktop it may be laid out as four columns separated by 1 px filo verticals under one ink line (no outer frame, no boxes); on the phone a 2x2 grid with hairlines is fine (the investor judge found it the quickest read).
- **Key figure notes** (graft from B): «Dall'inizio: 9.840 € di utile, 1.400 € di interessi» under Interessi e utili incassati; «Il capitale delle chiuse è già rientrato» under Operazioni; «Capitale, interessi e utili, a oggi» next to the cumulative Rientrato of the chart.
- **Cronoprogramma** (desktop): one time axis (years and quarters, an «Oggi» tag at the line), one row per operation: name (Bodoni 18-20), 48 px greyscale thumbnail, capital, state with the 5-step glyph, formula; done phases as solid black bars with the phase name inside when there is room; from Oggi, two hatched lanes of identical weight, worst case above and target below, at least 10 px tall, ending in an empty diamond at the estimated closing, with the notes «Scenario peggiore: chiusura apr 2028» / «Target: chiusura ott 2027» (worst case first); a closed operation ends with a solid black arrow and «Chiusa il 15/04/2026». No always-visible grey leader lines: the link between a row and its money events appears only on hover and focus (the other rows dim).
- **On the phone** the cronoprogramma is NOT shrunk: each operation becomes a row of text (thumbnail, name, state with glyph, capital) followed by its own small carta table «Da qui alla chiusura» with columns Scenario peggiore | Target (e.g. Rimborso del capitale apr 2028 | ott 2027; Utile a te 1.200 | 6.300 €; Chiusura dic 2027 | giu 2027). No mark under 8 px, no hatching carrying meaning below 10 px.
- **Money chart** (versato e rientrato): cumulative steps on the same time axis as the cronoprogramma on desktop, cut at Oggi; versato solid 3 px, rientrato 2 px with small empty squares at events; event labels on the steps on desktop («Sassari +35.000 €», «Quartu, interessi +1.400 €»); after Oggi a dashed line to the empty diamond of the next expected payment. The SVG is aria-hidden; a details with a +/− square opens the data table (tabular figures right-aligned). On the phone the axis values sit in the empty future zone and the event labels live in the table.
- **Next expected payment**: an estimate panel with what, which operation (link), the scenario pair (date under each value) and «Tra 144 giorni». On the Panoramica it must be visible above the fold at 1440x900 and 1280x800 (in the carta column under the result).
- **Worst-case notes**: an always-open section «Che cosa c'è nello scenario peggiore» on carta: one plain sentence per operation (no «+» to discover it).
- **Updates from the site** (Dal cantiere): date, operation, text; a «Nuovo» chip (filled black, white text) when unread; 4 px black rule on the left of an unread item.
- **Works progress bar**: done part solid, a tick at the planned-to-date position, the values written in text next to it (bar aria-hidden).
- **Photos** (graft from C): greyscale (`filter: grayscale(1)`), never mirrored or invented; a phase without a photo yet is a carta frame with the Stima chip and the months. The before/during/after contact sheet with radio inputs + :has() (C) belongs to the operation detail, not to the Panoramica. On the Panoramica: 48 px thumbnails in the desktop rows; on the phone, the operation rows carry the thumbnail.
- **Segmented control** (graft from B): radio inputs styled as a segmented row (1 px ink frame, selected segment filled black, 44 px targets, arrow keys move). Use it where filtering or switching is real: Movimenti filters, language switch. Do not add dashboard controls to the Panoramica.
- **Buttons**: primary filled black (one per screen at most), secondary 1 px ink frame, tertiary text link. Height 44 px (48 on the phone for the main action). Sharp corners. Hover: invert. Focus: 2 px ink ring with 3 px offset.
- **Fields**: label above, 1 px fumo frame (48 px tall), 2 px ink frame on focus, note and error under the field (aria-describedby, aria-invalid); the 6-digit code field in Bodoni large with wide tracking.
- **Tables**: header 13 px grafite with a 1 px ink line under it, rows separated by 1 px filo, numbers right-aligned in Hanken tabular, caption visible or for screen readers. On the phone, a table that cannot fit becomes stacked rows; horizontal scroll only inside a focusable region.
- **Counters and badges**: black square with white figure (inverted in dark mode), with screen-reader text («1 nuovo»).
- **Icons**: one set drawn on a 24 px grid with a 1.5 px stroke, square caps and miter joins (sharp, like the rest), shown at 20 px in the sidebar and 24 px in the tab bar; the current tab may use a filled variant. Inline SVG, aria-hidden.
- **Skeletons** (loading): neutral bars in --filo, never carta (carta means estimate), in the shape of the real content.

## 6. The Panoramica (what the foundation builds)

Desktop (>= 1180), left of the Oggi line on white / right of it on carta:
1. Top strip: «Panoramica», data timestamp | (carta) Stima legend.
2. Left: «Giulia Esempio» is not needed in the strip if the sidebar shows the person; the opening statement h1 «Oggi hai 75.000 € in due operazioni aperte.» and the sentence under it; then the four key figures as a ledger with their notes. Right (carta): «Risultato previsto delle operazioni aperte» (scenario pair with addendi, explanation that it is not a promise) and «Prossimo incasso previsto» (pair with dates, «Tra 144 giorni», the sentence why they coincide).
3. Full width, crossing the line: «Le tue operazioni» as the cronoprogramma (rows with thumbnails), with «Vedi tutte le operazioni»; Cagliari's row says how it closed against the estimate made at the start (realised 9.840 € between the worst case and the target, one month later than the target).
4. Full width, same axis: «Versato e rientrato», the money chart, with the next payment diamond in the carta zone, and the data table in a details.
5. Left: «Dal cantiere» (latest updates, «Vedi tutti gli avvisi»). Right (carta): «Che cosa c'è nello scenario peggiore».
6. Footer line.

Phone: top bar; statement; sentence; key figures 2x2; the carta band («Da oggi in avanti sono stime…»), Risultato previsto (pair + addendi), Prossimo incasso (pair + «Tra 144 giorni»); «Le tue operazioni» as text rows each with its carta table «Da qui alla chiusura» (Cagliari: the closing against the start estimate); «Versato e rientrato» (chart + table); «Dal cantiere»; «Che cosa c'è nello scenario peggiore»; footer; tab bar. The four answers (how much is in, what came back, what is expected with worst case and target, what happens next) within about two screens.

## 7. Must avoid (from the judges)
- Boxed KPI cards; the SaaS dashboard look; controls nobody needs (Tutte/Aperte/Chiuse, Grafico/Dati on the Panoramica).
- Heavy black masses that compete with the content (black sidebar, black tab bar).
- Grey leader lines always visible; marks under 8 px; hatching under 10 px carrying meaning; phases reduced to nameless black blocks.
- Any single future value on white or without the pair; ranges written target-first; a figure that adds realised and estimated together.
- Bodoni with automatic optical size at large figures; the Bodoni €; Bodoni under 18 px; fragmented type scales.
- Text truncated, overlapping or cut at the edge at any of the widths in 3.4; empty columns when something cannot stay sticky; empty carta blocks.
- Translucent veils, menus that float over content without being a sheet, grey monograms on black.
- Explanations of uncertainty hidden behind a «+».
- Animations that delay reading figures; screenshots taken mid-animation (wait for animations to end or emulate reduced motion when you verify).
- The general AI tells: cream + terracotta, acid accents, ALL-CAPS eyebrows, middle-dot meta strings, monospace labels, arrows appended to links, a single accented word in a headline.
