# Roadmap FeedMiao — MiaoMeteo Lite e MiaoCards (bozza di lavoro)
Data: 1 gennaio 2027

Documento di progettazione, non di implementazione. Stabile, Alpha, abbonamenti e build non modificati.

## Lista delle decisioni
- [x] Progettare un MiaoMeteo Lite gratuito, ridotto alle previsioni giornaliere (7 giorni, MiaoIcons originali, min/max, località facoltativa, palette app).
- [x] Scegliere MET Norway come primo candidato da verificare: licenza CC BY 4.0, utilizzo commerciale consentito entro le condizioni del servizio. Nessuna API key o abbonamento API da attivare.
- [ ] Verificare condizioni d'uso con il titolare del progetto (accettazione personale), qualità in diverse località, mapping simboli, fuso orario e min/max giornaliere derivati. Attribuire fonte e modifiche. Usare HTTPS, User-Agent identificativo, cache rispettosa di Expires/Last-Modified, proxy e limite globale prudente (proposta 5 req/s, sotto i 20 req/s indicati dal provider). Aggiornamento su richiesta quando l'app è visibile, al massimo ogni 24h per località salvo errori/nuova città; nessun polling in background. Mostrare data dei dati e cache offline.
- [ ] Implementare Lite separatamente dal prototipo MiaoMeteo avanzato; mantenere quest'ultimo in archivio Alpha. Non attivare UV, AQI, umidità, vento, orarie, temperatura percepita, alba/tramonto.
- [x] Progettare una prima collezione di 100 MiaoCards: gatti cosplay con atmosfera anime. Personaggi di riferimento e nomi definitivi da scegliere insieme.
- [ ] Approvare una direzione grafica e le prime 10 illustrazioni campione prima di produrre le altre 90; tutte le illustrazioni devono essere originali e coerenti con le MiaoIcons.
- [ ] Prima di utilizzare commercialmente riferimenti specifici a franchise, personaggi, nomi, costumi o simboli riconoscibili, verificare licenze e permessi; i concept sottostanti sono archetipi originali, non un elenco di personaggi ufficiali.
- [ ] Album stagionali, schede numerate, archivio stagioni precedenti, progresso e filtri per rarità.
- [ ] Uovo gratuito quotidiano, doppioni convertibili in frammenti (proposta), nessuna rivendita o conversione in denaro.
- [ ] MiaoShop e MiaoSupporter da definire separatamente; acquisti reali solo con consenso, verifiche Google Play, ripristino acquisti, saldo verificato lato server, probabilità esplicite prima di qualsiasi acquisto casuale. Valutare pacchetti a contenuto noto come opzione più trasparente.
- [ ] Nessuna compilazione, pubblicazione o attivazione di servizi a pagamento senza approvazione.

## Rarità proposte (da approvare)
| Rarità | Carte | Colore | Probabilità per schiusa (bozza) |
| --- | ---: | --- | ---: |
| Comune | 55 | Grigio perla | 65% |
| Rara | 30 | Blu | 25% |
| Epica | 12 | Viola | 9% |
| Leggendaria | 3 | Oro | 1% |
| Totale | 100 | — | 100% |

Le percentuali sono complessive per classe, non per singola carta; se la scelta all'interno di una classe è uniforme, probabilità di una singola leggendaria = 1% / 3. Il sistema esistente Alpha utilizza 18 avatar e tre classi; nessun cambio al codice del prototipo è autorizzato da questa bozza. Simulare equità, duplicati e tempi di completamento prima di fissare le probabilità.

## Direzione grafica
- Formato verticale (2:3), silhouette della faccina FeedMiao riconoscibile, linee pulite, occhi e bocca coerenti; costume e accessori leggibili anche in miniatura.
- Cornice, fondo e rarità con stile della palette FeedMiao; indicatore testuale della rarità oltre al colore.
- 100 illustrazioni distinte con numerazione stabile, nome provvisorio separato dall'ID, nessun logo ufficiale di franchise.
- Prima produrre dieci campioni, poi l'intera collezione. Le descrizioni sono proposte di design, non immagini completate.

## Catalogo concettuale — 100 carte


### 1. Ninja e arti marziali

| ID | Rarità | Concept provvisorio |
| --- | --- | --- |
| MC-001 | Comune | Gatto ninja delle foglie d'autunno con fascia di lino e ventaglio |
| MC-002 | Comune | Gatto allievo di dojo con kimono verde e cintura bianca |
| MC-003 | Comune | Gatto corriere ninja con mantello corto e pergamena |
| MC-004 | Comune | Gatto karateka con guantini rossi e fascia alla zampa |
| MC-005 | Comune | Gatto guerriero della pioggia con cappello di paglia conico e mantello |
| MC-006 | Comune | Gatto apprendista del fuoco con veste color mattone |
| MC-007 | Comune | Gatto lottatore delle montagne con bracciali di corda |
| MC-008 | Comune | Gatto maestro della meditazione con rosario di legno |
| MC-009 | Comune | Gatto samurai di bambù con casacca a righe e katana stilizzata |
| MC-010 | Comune | Gatto ninja delle nevi con sciarpa ricamata |
| MC-011 | Comune | Gatto guardiano dei ciliegi con haori rosa e fiore |
| MC-012 | Rara | Gatto guerriero del fulmine con tracce elettriche turchesi |
| MC-013 | Rara | Gatto ninja mascherato con mantello blu notte e fiocchi di carta |
| MC-014 | Rara | Gatto duellante delle sabbie con mantello ocra e clessidra |
| MC-015 | Rara | Gatto maestro delle ombre con ombre teatrali a forma di zampa |
| MC-016 | Rara | Gatto guerriera delle cascate con veste acquamarina |
| MC-017 | Rara | Gatto lottatore del vento con nastro volante e foglie |
| MC-018 | Epica | Gatto samurai dell'eclissi con armatura viola e disco lunare |
| MC-019 | Epica | Gatto ninja dei sigilli stellari con pergamene luminose |
| MC-020 | Leggendaria | Gatto guardiano dei nove cieli con nove nastri di luce originali |

### 2. Pirateria e grandi avventure

| ID | Rarità | Concept provvisorio |
| --- | --- | --- |
| MC-021 | Comune | Gatto mozzo con cappello di tela e bussola |
| MC-022 | Comune | Gatto cartografo con monocolo e mappa disegnata a zampe |
| MC-023 | Comune | Gatto cuoco di bordo con grembiule e cucchiaio |
| MC-024 | Comune | Gatto esploratore delle isole con zaino e binocolo |
| MC-025 | Comune | Gatto medico di bordo con borsa a croce di zampa |
| MC-026 | Comune | Gatto timoniere con giacca a righe marinare |
| MC-027 | Comune | Gatto pescatore di stelle con canna e pesce luminoso |
| MC-028 | Comune | Gatto cercatore di tesori con pala e bandana |
| MC-029 | Comune | Gatto piratessa dei coralli con orecchini di perle |
| MC-030 | Comune | Gatto musicista della nave con violino tascabile |
| MC-031 | Comune | Gatto messaggero delle maree con bottiglia e conchiglia |
| MC-032 | Rara | Gatto capitano del sole con cappello a tricorno e piuma |
| MC-033 | Rara | Gatto duellante dei sette porti con sciabola giocattolo e fibbia |
| MC-034 | Rara | Gatto inventore navale con occhiali e attrezzi |
| MC-035 | Rara | Gatto navigatore delle tempeste con mantello cerato |
| MC-036 | Rara | Gatto pirata dell'aurora con vele colorate |
| MC-037 | Rara | Gatto custode dell'isola volante con chiave alata |
| MC-038 | Epica | Gatto signore degli abissi con corona di conchiglie e luna marina |
| MC-039 | Epica | Gatto ammiraglia del mare di nuvole con uniforme luminosa |
| MC-040 | Leggendaria | Gatto imperatrice delle maree astrali con corona a stella marina |

### 3. Magia e mondi fantasy

| ID | Rarità | Concept provvisorio |
| --- | --- | --- |
| MC-041 | Comune | Gatto streghetta con cappello a punta e borsetta a forma di luna |
| MC-042 | Comune | Gatto alchimista con grembiule e fiala colorata |
| MC-043 | Comune | Gatto druido con foglie e bastone floreale |
| MC-044 | Comune | Gatto apprendista di magia con libro rilegato |
| MC-045 | Comune | Gatto custode del bosco con corna di rametti finte |
| MC-046 | Comune | Gatto cavaliere della luce con tunica e scudo a zampa |
| MC-047 | Comune | Gatto arciere delle fate con arco giocattolo e cappuccio |
| MC-048 | Comune | Gatto guaritore con ciondolo di cristallo |
| MC-049 | Comune | Gatto stregone dei funghi con funghetti sul cappello |
| MC-050 | Comune | Gatto bibliotecario magico con mantellina e segnalibro |
| MC-051 | Comune | Gatto messaggera delle lucciole con lanterna |
| MC-052 | Rara | Gatto maga delle stelle con bacchetta e veste blu |
| MC-053 | Rara | Gatto evocatore dei draghetti con uovo e cappuccio |
| MC-054 | Rara | Gatto cavaliere del ghiaccio con armatura cristallina |
| MC-055 | Rara | Gatto mago delle illusioni con carte a tema zampa |
| MC-056 | Rara | Gatto regina del giardino incantato con diadema di petali |
| MC-057 | Rara | Gatto incantatore dei sogni con mantello a nuvole |
| MC-058 | Epica | Gatto arcimago dell'aurora con corona prismatica |
| MC-059 | Epica | Gatto cavaliere del drago di carta con armatura color smeraldo |
| MC-060 | Leggendaria | Gatto stella eterna con corolla di costellazioni |

### 4. Mecha e fantascienza

| ID | Rarità | Concept provvisorio |
| --- | --- | --- |
| MC-061 | Comune | Gatto pilota di robot con casco e tuta arancio |
| MC-062 | Comune | Gatto tecnico del garage con chiave inglese e visiera |
| MC-063 | Comune | Gatto astronauta lunare con casco trasparente |
| MC-064 | Comune | Gatto corriere galattico con zaino a razzo |
| MC-065 | Comune | Gatto hacker fantasy con occhiali e tastiera miniaturizzata |
| MC-066 | Comune | Gatto esploratrice di pianeti con cappello antenna |
| MC-067 | Comune | Gatto androide con orecchie meccaniche e LED verdi |
| MC-068 | Comune | Gatto riparatore di satelliti con cintura multiuso |
| MC-069 | Comune | Gatto agente spaziale con badge originale e visore |
| MC-070 | Comune | Gatto studioso alieno con tuta e provette |
| MC-071 | Comune | Gatto pilota del treno stellare con berretto e biglietto |
| MC-072 | Rara | Gatto mecha del fuoco con spallacci rubino |
| MC-073 | Rara | Gatto investigatore cibernetico con trench e visore |
| MC-074 | Rara | Gatto comandante di flotta con giacca bianca e pennant |
| MC-075 | Rara | Gatto pilota del fulmine con armatura gialla geometrica |
| MC-076 | Rara | Gatto robot delle profondità con casco e luci marine |
| MC-077 | Rara | Gatto racer orbitale con tuta aerodinamica |
| MC-078 | Epica | Gatto mecha dell'eclissi con corazza nero-argento |
| MC-079 | Epica | Gatto custode della nebulosa con ali meccaniche e rosa cosmica |
| MC-080 | Epica | Gatto pilota dell'aurora boreale con armatura prismatica |

### 5. Accademie, musica e sport

| ID | Rarità | Concept provvisorio |
| --- | --- | --- |
| MC-081 | Comune | Gatto studente dell'accademia con blazer e taccuino |
| MC-082 | Comune | Gatto detective con lente e cappello a quadri |
| MC-083 | Comune | Gatto pallavolista con canotta e pallone a zampa |
| MC-084 | Comune | Gatto calciatore con maglia originale e scarpette |
| MC-085 | Comune | Gatto tennista con fascia e racchetta |
| MC-086 | Comune | Gatto cantante idol con microfono e fiocco |
| MC-087 | Comune | Gatto chef del festival con grembiule e sushi illustrato |
| MC-088 | Comune | Gatto disegnatore di manga con pennino e sketchbook |
| MC-089 | Comune | Gatto pattinatrice con abito a stelline e pattini |
| MC-090 | Comune | Gatto musicista jazz con cappello e sassofono |
| MC-091 | Comune | Gatto ciclista con caschetto e guantini |
| MC-092 | Rara | Gatto capitano della squadra scolastica con fascia e medaglia |
| MC-093 | Rara | Gatto detective del club occulto con lanterna e taccuino |
| MC-094 | Rara | Gatto campionessa di ginnastica con nastro arcobaleno |
| MC-095 | Rara | Gatto idol della luna con costume lavanda e luci palco |
| MC-096 | Rara | Gatto campione delle arti culinarie con toque e piatto luminoso |
| MC-097 | Rara | Gatto batterista della band di scuola con bacchette |
| MC-098 | Epica | Gatto regista delle stelle con cinepresa rétro e pellicola |
| MC-099 | Epica | Gatto atleta della cometa con tuta iridescente e scia |
| MC-100 | Epica | Gatto diva del festival galattico con microfono astrale |

## Fonti tecniche meteo
- https://api.met.no/doc/TermsOfService
- https://api.met.no/doc/FAQ
- https://api.met.no/weatherapi/locationforecast/2.0/documentation

## Decisioni successive (sostituiscono le bozze precedenti)
- MiaoVerse: 100 gatti originali e distinti, 10 universi da 10 carte; Cyberpunk, Steampunk, fantasy, samurai, pirati, mitologia egizia e nordica, horror gotico, spazio, post-apocalittico. Stili misti con prevalenza Ukiyo-e, 3D, fumetto e anime. Cornice universale 04, colori per rarità.
- MiaoChest sostituisce l'uovo: 1/2/3/5 carte per forziere comune/raro/epico/leggendario; forziere gratuito quotidiano, premi missioni e livello.
- MiaoCraft: doppioni 1/3/8/20 frammenti, costo carta mancante 5/15/40/100. Non distruggere ultima copia.
- MiaoQuest 100 livelli; premio superiore sostituisce quello inferiore ogni 5, 10, 25 livelli. MiaoPrestige e classifica mondiale futuri; non attivi nella Beta locale.
- MiaoSupporter €0,99/mese: rimuove pubblicità; 2 rari, 2 epici, 1 leggendario ogni mese (15 carte). Nessun acquisto effettivo in Beta. Pubblicità Oggi 2 posizioni, RSS/Telegram ogni 6, lettore all'inizio. Nessun annuncio reale in Beta.
- Beta 3.1.0-beta.1 basata su main cbfc398340a73907460a49daf3c70272de4baedf: ID Android app.sfoglia.rss.beta, accesso/sync cloud e aggiornamenti bloccati per proteggere la stabile; progressi locali. 10 carte Cyberpunk demo (tavola, non asset singoli); le altre 90 e revisione stili devono ancora essere prodotte. Restano le 50 armature esistenti, livelli 51–100 premi senza nuovi avatar.
- Weather Lite: route server /api/weather-lite, MET spento finché il titolare non accetta esplicitamente le condizioni e configura MET_TERMS_ACCEPTED=true e MET_USER_AGENT con identificativo e contatto reali. Cache RAM per coordinate arrotondate, limite 5 richieste/s per singolo processo, TTL almeno 24 ore o Expires, dedup richieste, arresto dopo 429/403. Per più istanze serve cache e limite condivisi. Min/max campionati e giorni UTC (non ancora locale della città), ricerca città Open-Meteo solo in test, licenza/geocoding produzione da risolvere. Nessuna chiamata live di test al provider.
- Test locale: npm run lint; npm run build; node --test tests/miaoverse-beta.test.mjs. Per test web isolato npm run dev su un'origine diversa dalla stabile, configurare VITE_API_BASE_URL per APK. Non usare dati reali nei test. Android SDK/Gradle signing non verificati in questo ambiente; nessun APK e nessuna release.
