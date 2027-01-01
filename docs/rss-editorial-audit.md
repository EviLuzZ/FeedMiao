# FeedMiao — revisione editoriale RSS/Atom (WIP)
Data di verifica: 2027-01-01. Base: `cbfc398340a73907460a49daf3c70272de4baedf` (main, v2.9.21). Branch: `feature/rss-editorial-permissions`.

**Non pronto per distribuzione.** Nessuna autorizzazione commerciale verificata: 11 fonti limitate, 30 non verificate, 0 autorizzate. Nessuna licenza è dedotta dalla pubblicità del feed. I link alle homepage nelle righe non verificate sono punti di partenza, non prove di permesso. Non è un parere legale. Nessuna release, migrazione di produzione o modifica a main.

## Flussi e file modificati

- `editorialRegistry.ts`: fonte centrale, endpoint esatto / origine esatta; permessi distinti RSS, estratti, integrale, immagini, archivio, commerciale, pubblicità, AI, TTS. Default negato. Per concedere un permesso serve documentare licenza, data e condizioni, anche commerciali.
- `clientRss.ts`, `server.ts`: controllo prima del batch, discovery, lettura e recupero OG; discovery per siti non verificati restituisce un riferimento, senza scaricarli. TTS AI server disabilitato perché il testo non ha provenienza dimostrabile.
- `ReaderDrawer.tsx`, `SitesView.tsx`, `ArticleCover.tsx`, `AdMobSlot.tsx`: lettore link-only con metadati, salvataggio, lettura manuale, note e raccolte; apertura della risorsa nel browser, senza iniezione HTML o overlay pubblicitari. Anche le posizioni Feed/Oggi sono disabilitate; resta il solo slot Quest di test già esistente, non una monetizzazione di produzione.
- `articleArchive.ts`, `savedArticles.ts`, `cloudSync.ts`, `digestNotification.ts`, `tts.ts`: riduzione dei contenuti non verificati a riferimenti; riscrittura locale conservando le chiavi e i link; filtro sincronizzazione e digest; TTS non autorizzato bloccato. Non è stata eseguita una cancellazione remota di qualsiasi copia già sincronizzata, vecchi backup o dati di altri dispositivi.
- `App.tsx`, Android `EditorialPolicy.java`, `BackgroundCheckJobService.java`, `FeedWidgetStore.java`, `MainActivity.java`: filtro feed widget/job, metadati widget senza immagini, browser Android ACTION_VIEW. Il catalogo Android è intenzionalmente fail-closed e dovrà essere generato dalla policy centrale prima di consentire feed in background.
- `public/privacy.html`: aggiornamento italiano/inglese. Nessuna nuova integrazione AI.
- `tests/editorial-permissions.test.mjs`: regressioni mirate con dati sintetici.

## Limiti e gate prima del rilascio
- Nessuna delle 41 fonti produce nuove notizie: tutti i feed sconosciuti o non autorizzati sono sospesi, i riferimenti preesistenti restano utilizzabili. Non è ancora l'esperienza RSS finale. Anche YouTube RSS, Telegram nel lettore condiviso e alcune copertine possono essere limitati; le altre sezioni non sono state certificate.
- Gli estrattori preesistenti sono ancora presenti ma bloccati per queste fonti. Prima di attivare qualsiasi grant occorre implementare e testare scope per singolo percorso, redirect, paywall e contenuti di terzi, TTL, rate limit, attribuzione, revoca e filtri in cache anche prima di memorizzare. Non autorizzare semplicemente un intero dominio.
- Conservazione fisica delle immagini già scaricate / snapshot storici e citazioni nelle annotazioni non completamente migrata. Verificare anche la sincronizzazione con client precedenti e Firestore, nonché il recupero dei backup personali. Nessuna misura reale di RAM, batteria o prestazioni Android eseguita.
- Premium: la versione di base non mostra una gestione di entitlement utilizzabile per il nuovo controllo; nessuna modifica a pagamenti o abbonamenti. Il solo slot Quest rimane opt-in e dimostrativo. Effettuare verifica specialistica anche delle policy Google Play e AdMob (https://support.google.com/googleplay/android-developer/answer/9888072 e https://support.google.com/publisherpolicies/answer/11112688).
- Test Android, firma APK e test manuali su dispositivo non completati: Gradle wrapper richiede download di 8.14.3, rete non raggiungibile. Non esiste un APK verificato.

## Verifiche
- `npm run lint`: superato.
- `npm run build`: superato.
- `node --import tsx --test tests/editorial-permissions.test.mjs`: 4/4.
- Smoke test Express locale in produzione con URL sintetici example.test: batch senza articoli, discovery link-only, articolo/OG/TTS HTTP 403 (5/5).
- Prima esecuzione suite completa: 259/272 passati, 13 falliti; confronto baseline 267/268 (1 fallimento preesistente OAuth/Crashlytics). I 12 aggiuntivi riguardano aspettative di fetch e cache su fonti sintetiche ora non autorizzate, immagini, digest e riuso: non sono stati nascosti o riscritti per farli passare. Serve aggiornare i test con una fixture esplicitamente autorizzata, separata dalla produzione, e verificare i flussi legacy prima del rilascio.
- `./gradlew :app:assembleDebug --offline`: bloccato dal download della distribuzione Gradle; nessuna conclusione sulla compilazione Java.

## Fonte per fonte

Permessi operativi per tutte le righe: RSS / estratti / integrale / immagini / archivio / commerciale / annunci / AI / TTS = non abilitati. I riferimenti esistenti non equivalgono a un grant per la ripubblicazione.

| Fonte | Stato | Condizioni / evidenza |
|---|---|---|
| Il Post | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.ilpost.it) |
| ANSA Top News | limited | RSS indicato per uso non commerciale; nessun consenso commerciale FeedMiao. [Riferimento](https://accessibile.ansa.it/sito/static/ansa_rss.html) |
| Corriere della Sera | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.corriere.it) |
| la Repubblica | unverified | Pagina RSS individuata; autorizzazione commerciale e di riproduzione non accertata. [Riferimento](https://www.repubblica.it/static/servizi/rss/) |
| Open Online | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.open.online) |
| Il Fatto Quotidiano | limited | Termini generali con riserva dei diritti; nessuna licenza FeedMiao accertata. [Riferimento](https://www.ilfattoquotidiano.it/termini-e-condizioni-dutilizzo-generali/) |
| Linkiesta | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.linkiesta.it) |
| Wired Italia | limited | Termini limitano copia ed estrazione; nessuna eccezione applicabile verificata. [Riferimento](https://www.wired.it/info/condizioni-dutilizzo/) |
| HDblog | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.hdblog.it) |
| DDay.it | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.dday.it) |
| The Verge | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.theverge.com) |
| Ars Technica | unverified | Elenco RSS, non prova di autorizzazione commerciale. [Riferimento](https://arstechnica.com/rss-feeds/) |
| Punto Informatico | limited | Note legali limitano la riproduzione; nessun consenso accertato. [Riferimento](https://www.punto-informatico.it/note-legali/) |
| Tom’s Hardware Italia | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.tomshw.it) |
| SmartWorld | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.smartworld.it) |
| Hardware Upgrade | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.hwupgrade.it) |
| Le Scienze | limited | Riserva TDM dichiarata; nessun permesso AI o commerciale accertato. [Riferimento](https://www.lescienze.it/corporate/tdm/lescienze/) |
| Focus.it | unverified | Condizioni individuate; licenza RSS commerciale non accertata. [Riferimento](https://www.focus.it/condizioni-di-utilizzo) |
| Quanta Magazine | limited | Termini limitano utilizzi commerciali; eventuali permessi specifici da verificare. [Riferimento](https://www.quantamagazine.org/terms-conditions/) |
| Media INAF | limited | CC BY-NC-SA 3.0 Italia con esclusioni di materiale terzo; uso commerciale non autorizzato. [Riferimento](https://www.media.inaf.it/cc/) |
| Scienza in Rete | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.scienzainrete.it) |
| Dezeen | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.dezeen.com) |
| Domus | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.domusweb.it) |
| Frizzifrizzi | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.frizzifrizzi.it) |
| It’s Nice That | unverified | Condizioni individuate; licenza commerciale non accertata. [Riferimento](https://www.itsnicethat.com/terms-conditions?cookie-preferences=true) |
| designboom | limited | Riproduzione parziale condizionata e diritti terzi; nessuna licenza commerciale generale accertata. [Riferimento](https://www.designboom.com/copyright/) |
| Internazionale | limited | CC BY-NC-SA 3.0 solo per alcuni contenuti originali; esclusioni per contenuti acquistati. [Riferimento](https://www.internazionale.it/copyright/) |
| Artribune | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.artribune.com) |
| Rivista Studio | unverified | Pagina consultabile, non prova di licenza RSS commerciale. [Riferimento](https://www.rivistastudio.com/terms/) |
| ilLibraio.it | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.illibraio.it) |
| Rolling Stone Italia | unverified | Termini individuati; nessuna autorizzazione FeedMiao accertata. [Riferimento](https://www.rollingstone.it/istituzionale/condizioni-dutilizzo/250200/) |
| Il Sole 24 Ore | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.ilsole24ore.com) |
| StartupItalia | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://startupitalia.eu) |
| Financial Times · World | limited | Condizioni di ripubblicazione su accordo specifico; nessun accordo FeedMiao. [Riferimento](https://legal.ft.com/wp-content/uploads/2022/07/Republishing-Terms-26-Aug-2022.pdf) |
| Forbes Italia | unverified | Termini individuati; permessi commerciali non accertati. [Riferimento](https://forbes.it/termini-e-condizioni-duso) |
| La Gazzetta dello Sport | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.gazzetta.it) |
| L’Ultimo Uomo | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.ultimouomo.com) |
| OA Sport | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.oasport.it) |
| FormulaPassion | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.formulapassion.it) |
| Aeon Essays | limited | RSS limitati all’uso personale non commerciale. [Riferimento](https://aeon.co/terms-of-use) |
| Dissapore | unverified | Ricerca di condizioni effettuata; nessuna autorizzazione commerciale verificabile trovata. [Riferimento](https://www.dissapore.com) |
