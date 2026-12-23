---
# Modello di scheda immobile. Copia questo file, toglilo dal nome il trattino basso
# iniziale (es. bilocale-via-roma.md) e compila. Il nome del file diventa l’indirizzo
# della pagina: /immobili/bilocale-via-roma
titolo: "Bilocale in via [VIA], Cagliari"
titolo_en: "One-bedroom flat in via [VIA], Cagliari"
contratto: vendita            # vendita | affitto
stato: disponibile            # disponibile | in_trattativa | venduto | affittato
citta: Cagliari
zona: "[QUARTIERE]"
tipo: appartamento            # appartamento | casa | villa | locale_commerciale | ufficio | terreno | box
mq: 60
locali: 2
bagni: 1
piano: "2° di 4"
classe_energetica: "[CLASSE]"
prezzo: 100000                # in euro; per l’affitto è il canone mensile. Toglilo per «Prezzo su richiesta»
sintesi: "Una riga che dice che cos’è e perché conta."
sintesi_en: "One line that says what it is and why it matters."
# Fotografie: mettile in src/assets/immobili/<nome-scheda>/ e indicale qui.
# copertina: ../../assets/immobili/bilocale-via-roma/01.jpg
# foto:
#   - src: ../../assets/immobili/bilocale-via-roma/01.jpg
#     alt: "Soggiorno con cucina a vista"
#     alt_en: "Living room with open kitchen"
# Se la stessa casa si vende in più modi (unità, pacchetti), la scheda mostra «da …» e fa scegliere:
# soluzioni:
#   - nome: "Bilocale"
#     nome_en: "One-bedroom flat"
#     nota: "56 m², soggiorno con cucina, camera, bagno"
#     nota_en: "56 m², living room with kitchen, bedroom, bathroom"
#     prezzo: 162000
#     stato: disponibile        # come sopra: una soluzione venduta resta visibile ma non si sceglie
# compreso: ["Impianti nuovi", "Bagno completo"]
# compreso_en: ["New systems", "Complete bathroom"]
# consegna: "Primavera 2027"
# consegna_en: "Spring 2027"
# planimetria: ../../assets/immobili/bilocale-via-roma/pianta.png
render: false                 # true = le immagini sono render: compare l'etichetta «Render»
pubblicato_il: 2026-12-01
bozza: false                  # true = si vede solo in locale
---

Descrizione in italiano, in Markdown. Due o tre paragrafi: com'è fatto, che lavori sono
stati eseguiti, che cosa c'è intorno.
