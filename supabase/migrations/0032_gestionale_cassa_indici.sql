-- 0032 · Cassa: le righe di un estratto conto si leggono per estratto.
--
-- La scheda di un estratto (/cassa/estratti/[id]) e il conteggio delle righe ancora da abbinare
-- filtrano righe_estratto per estratto_id e le ordinano per data; la cancellazione a cascata da
-- estratti_conto cerca le righe per estratto_id. Finora c'era solo l'indice (stato, data) della
-- 0007, che non aiuta nessuna delle due: con un estratto al mese per qualche anno le righe sono
-- migliaia. Nessuna tabella nuova, nessun permesso cambiato.

create index if not exists righe_estratto_estratto_idx on public.righe_estratto (estratto_id, data);
