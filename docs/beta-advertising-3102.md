# FeedMiao 3.1.0-beta.2 — piano pubblicitario prudenziale
Beta isolata app.sfoglia.rss.beta, basata sulla revisione editoriale + prototipo MiaoVerse beta.1. Non è una release: build di test con firma debug, dati separati, account/aggiornamenti di produzione disabilitati. Il debug APK può richiedere reinstallazione della sola Beta se la firma precedente è diversa.

- Oggi: un solo slot dopo il contatore locale delle notizie da leggere, solo con contenuto.
- Quest: uno dopo le sfide, con profilo attivo.
- MiaoAlbum: uno dopo le carte, con almeno una carta posseduta.
- Statistiche: uno dopo i grafici, con almeno una sessione.
- Nessun annuncio in Feed/reader/Telegram/YouTube/meteo. RSS non riabilitato finché manca una verifica specifica dei permessi e del valore aggiunto.
- Supporter simulato: nessuno slot o video. Nessun acquisto.
- Video volontario: Google test rewarded ID, consenso/opt-in, ricompensa fissa non trasferibile (cornice dorata locale), solo quando l'SDK segnala il completamento. Nessuna modifica alle carte o al forziere gratuito. Il video non è offerto se indisponibile. Gli annunci nativi usano esclusivamente unità di prova; nessun ricavo.
- Identificativo demo AdMob e package beta verificati; nessun account reale Firebase (configurazione locale isolata).
- 10 carte di prova, non collezione definitiva; nessun elemento a pagamento. Le funzioni RSS restano limitate come nel report editoriale.
- Typecheck e build web superati; 12 test mirati superati. La suite legacy può fallire per policy e isolamento: APK solo diagnostico, non pubblicabile. Workflow dedicato produce un artefatto GitHub, non una release e non scrive su main.
