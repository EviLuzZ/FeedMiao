<div align="center">
  <img src="public/feature-graphic.png" alt="FeedMiao — News, Telegram, Prezzi Amazon" width="100%" />

  <br /><br />

  <h1>FeedMiao</h1>
  <p><strong>Tutto ciò che segui in un'unica app: notizie, canali Telegram e cali di prezzo Amazon.<br />Gratuita, senza pubblicità e senza algoritmi.</strong></p>

  <p>
    <a href="https://github.com/EviLuzZ/FeedMiao/releases">Scarica ultima release (Android APK &amp; Windows Widget)</a>
  </p>
</div>

---

## Perché FeedMiao

- **Le tue notizie, zero pubblicità** — Aggiungi i siti RSS che preferisci o parti subito con i pacchetti consigliati. Niente feed pilotati da algoritmi, niente banner invasivi.
- **Canali Telegram integrati** — Leggi i canali pubblici Telegram insieme alle tue notizie, con ricerca rapida e notifiche sui tag che segui.
- **Monitoraggio prezzi Amazon** — Salva i prodotti che ti interessano, controlla lo storico e ricevi un avviso appena scende il prezzo.
- **Solo gli avvisi che contano** — Imposta parole chiave e tag personalizzati per ricevere notifiche mirate in tempo reale.
- **Android, Tablet e Widget Windows** — Sempre sincronizzata con un account opzionale (email o Google) e utilizzabile anche come comodo widget desktop su Windows.
- **Personalizzabile e leggera** — Modalità chiara e scura ad alto contrasto, 12 palette colori, font regolabili, lettura vocale e archivio offline locale.

---

## Novità — 2.1.6

Consultare le [note della versione](release-notes/v2.1.6.md).

## Novità — 2.1.5

Consultare le [note della versione](release-notes/v2.1.5.md).

## Novità — 2.1.4

Consultare le [note della versione](release-notes/v2.1.4.md).

## Novità — 2.1.3

Consultare le [note della versione](release-notes/v2.1.3.md).

## Novità — 2.1.2

- Backup JSON: salva e ripristina posizione, dimensione e visibilità dei moduli di Oggi, preferenze dei gesti e articoli nascosti. I backup precedenti non cancellano queste preferenze.
- Amazon: notifiche dei ribassi coerenti con aggiornamenti simultanei; prezzi precedenti non sovrascrivono letture più recenti, storico senza duplicati e controlli senza prezzo segnalati correttamente.
- Rimossi ricerca legacy, client AI vocale non utilizzato (resta la lettura vocale del dispositivo), vecchio algoritmo digest e funzioni non referenziate. Eliminata la richiesta Firestore di prova eseguita a ogni avvio, senza toccare la sincronizzazione cloud.
- Aggiornamento verificato rispetto alla 2.1.1 prima della pubblicazione: identificativo Android invariato e versionCode incrementato.

## Novità — 2.1.1

- Diagnostica in Opzioni › Informazioni e assistenza: tempi di aggiornamento RSS, Telegram, YouTube e Amazon, contatori di richieste dei contenuti, condivisione delle operazioni, memoria e cache, stato cloud e controlli Android.
- Report JSON esportabile su richiesta, senza indirizzi delle fonti, contenuti, nomi, ricerca, account o messaggi dei log. I contatori in primo piano valgono per la sessione; le metriche RAM sono stime del singolo processo / heap, non del consumo totale del dispositivo. Nessun timer aggiuntivo.
- Corretto lo stato dell'ultimo ciclo in background: distingue successi parziali, errori, assenza di lavoro e interruzioni. Conteggi e durata registrati per l'ultimo ciclo misurato.
- Ridotto il lavoro in primo piano in assenza di fonti abilitate, ricalcolo firma YouTube e scansioni destinate al widget fuori da Android.

## Novità — 2.1.0

- Oggi modulare: trascina i moduli nella posizione desiderata (oppure usa le frecce), aggiungili o nascondili, scegli larghezza e quantità di anteprime dove compatibile.
- Nuovi moduli facoltativi per salvati, prezzi Amazon in calo, video YouTube, Telegram e argomenti preferiti; layout Essenziale, Lettore e Multimediale, con ripristino esplicito.
- Impostazioni locali migrate dalla 2.0.8 senza perdere l'ordine, le fonti o le sezioni attive. Cinque notizie in evidenza quando disponibili; statistiche nell'icona separata.
- Le anteprime riutilizzano dati esistenti: moduli nascosti non costruiscono le liste, anteprime limitate e nessun nuovo processo di rete; modalità compatta senza copertine.

## Novità — 2.0.8

- Feed, Salvati e YouTube: gruppi di schede montati vicino alla zona visibile, con altezza conservata nello scorrimento. Feed e scorciatoie da tastiera usano un unico modello filtrato.
- Richieste identiche in corso condivise e accodate con concorrenza limitata. Cache temporanee LRU con scadenza e budget stimato, senza modificare archivio offline o salvati.
- Le copertine mancanti si cercano solo al tocco; le immagini disponibili rispettano il criterio scelto (sempre, Wi-Fi o su richiesta), anche in YouTube, Amazon e lettore.
- Timer di aggiornamento sospeso quando l’app non è visibile; controlli Amazon automatici in primo piano ad almeno 30 minuti di distanza, manuali sempre disponibili. Nessun pre-caricamento miniature del widget quando non sono installati widget.
- Rimossi tre componenti legacy non referenziati (menu, ricerca, impostazioni fonti); verifica statica di import e variabili inutilizzati nella pipeline di build.

## Novità — 2.0.7

- Oggi: dashboard essenziale con conteggio non letti, quattro schede delle fonti, ultimo digest e fino a cinque contenuti in evidenza. Le statistiche dettagliate si aprono dall’icona in alto.
- Personalizza la visibilità e l’ordine delle sezioni e delle schede, anche in modalità scura; preferenze precedenti migrate al nuovo layout.
- Aggiornamenti RSS, Telegram e Amazon non sovrapposti; cache YouTube condivisa, recupero immagini automatico conforme alle preferenze di rete.

## Novità — 2.0.6

- Tutorial dei tre gesti mostrato una sola volta sui dispositivi touch, al primo accesso a Oggi o Feed; prova i gesti su una scheda dimostrativa, oppure salta.
- Opzioni → Aspetto e lettura → Lettura → Gesture e azioni rapide: rivedi il tutorial, disattiva i gesti, inverti destra/sinistra e attiva la vibrazione di conferma opzionale.
- Le preferenze sono locali; i pulsanti con i tre puntini restano accessibili anche con le gesture disattivate. Il feedback Android rispetta le impostazioni del dispositivo.

## Novità — 2.0.5

- Oggi: riepilogo compatto con notizie da leggere, letture registrate e tempo di lettura odierno; barra di avanzamento e accesso alle statistiche dettagliate.
- Apri l’ultimo digest ricevuto da Oggi, anche dopo aver rimosso la notifica; l’anteprima è identificata come tale.
- Oggi e Feed: scorri a destra per cambiare lo stato letto/non letto, a sinistra per salvare/rimuovere dai salvati, pressione prolungata per azioni rapide. Il menu azioni consente anche condivisione, copia link, browser e nascondere singoli articoli senza cancellarli.
- Gli articoli nascosti si possono ripristinare dal Feed; i dati rimangono in locale.

## Novità — 2.0.4

- Toccando la notifica del digest giornaliero o dell’anteprima si apre il riepilogo, non soltanto l’app.
- Il riepilogo contiene le notizie effettivamente selezionate al momento dell’invio; ciascuna può essere aperta nel lettore, anche se non è ancora nel feed in memoria.
- Apertura gestita sia a freddo sia quando FeedMiao è già in esecuzione. Le anteprime non consumano l’invio programmato.
- Si mantengono le correzioni alla tastiera e la compatibilità con la firma APK precedente.

## Novità — 2.0.3

- Android: un solo gestore dello spazio occupato dalla tastiera e dalle barre di sistema, tramite Capacitor 8.
- La navigazione inferiore si nasconde durante la digitazione quando la tastiera riduce lo spazio disponibile e riappare alla chiusura.
- I campi di testo rimangono nella zona visibile, senza applicare due volte il ridimensionamento della finestra.
- Nessuna modifica ai dati o all’identificativo Android.

## Novità — 2.0.2

- Opzioni raggruppate in Personalizzazione, Notizie, Gestione app e Supporto.
- Aspetto e lettura in un’unica pagina con due schede; preferenze feed separate dalle attività in background.
- Statistiche di lettura accessibili dall’icona in Oggi, con periodi 7/30 giorni e tutto lo storico disponibile, grafici e dettagli espandibili.
- Registrazione e azzeramento delle statistiche in Dati e privacy. Gestione fonti dalla scheda Fonti; aggiornamento dell’app direttamente dal menu.
- Mantiene impostazioni, dati e identificativo Android della versione precedente.

## Novità — 2.0.1

- Orari di silenzio rispettati anche da notifiche Amazon, digest programmato e controlli in background.
- Pulizia dell'archivio e dei dati del widget, senza ripristinare file da un aggiornamento già in corso.
- Ricerca aggiornamenti Android limitata alle release stabili con APK installabile.
- Backup JSON v3 con configurazione predefinita del widget, preferenze di lettura, batteria, digest, filtri, letture, raccolte e annotazioni; compatibile con i vecchi backup.

## Novità — 2.0.0

- Impostazioni riorganizzate: menu compatto, statistiche separate, account e privacy distinti; notifiche, aggiornamenti e organizzazione del feed nelle sezioni dedicate.
- Widget Android rinnovato con configurazione per singolo widget, temi e azioni rapide.
- Correzioni alla configurazione del widget e al digest nativo; controllo compatibilità APK prima di pubblicare la release.

- **Ricerca universale**: apri «Cerca in FeedMiao» per trovare articoli RSS, post Telegram, video dei canali YouTube seguiti, preferiti e prodotti Amazon. I risultati si basano sui contenuti disponibili, senza inviare il testo della ricerca a un servizio esterno.
- **Digest giornaliero**: da Impostazioni → Notifiche, scegli orario e numero di notizie. Su Android il riepilogo può arrivare anche ad app chiusa, se i controlli in background sono attivi, le notifiche sono consentite e il sistema operativo esegue il job. Wi-Fi, risparmio energetico e ottimizzazioni della batteria possono ritardarlo. Il digest usa le notizie non lette delle ultime 24 ore ed esclude le parole nascoste.
- L'anteprima del digest non consuma l'invio programmato.

### Verifica delle nuove funzionalità

```bash
node --test tests/*.test.mjs
npm run lint
```

---

## Download

Trovi sempre le build più recenti nella sezione [Releases](https://github.com/EviLuzZ/FeedMiao/releases):

- **Android (Smartphone & Tablet)**: file `.apk` installabile direttamente
- **Windows (Desktop Widget)**: versione **Portable** (senza installazione) o **Setup**

> **Privacy e fiducia:** FeedMiao è gratuita e priva di pubblicità o tracciamento. L'account è **opzionale** e serve solo se desideri sincronizzare i tuoi dati tra più dispositivi.

---

## Testi pronti per Google Play Store

- **Titolo (max 30 caratteri)**  
  `FeedMiao: News, TG e Prezzi` *(27 caratteri)*

- **Descrizione breve (max 80 caratteri)**  
  `News, canali Telegram e prezzi Amazon in un'unica app senza pubblicità.` *(71 caratteri)*

- **Descrizione completa**
  > Segui solo ciò che ti interessa davvero, senza algoritmi, senza pubblicità e in un unico posto.
  >
  > **FeedMiao** unisce in un'app veloce e pulita:
  > - **Feed RSS**: aggiungi i tuoi siti preferiti o scegli i pacchetti pronti al primo avvio (Notizie, Tecnologia, Scienza, Design) e leggi gli articoli con comoda modalità lettura e voce narrante.
  > - **Canali Telegram**: segui i canali pubblici insieme alle tue news, con ricerca e filtri per tag.
  > - **Tracker prezzi Amazon**: controlla l'andamento dei prezzi nel tempo e ricevi una notifica appena un prodotto scende di prezzo o raggiunge la tua soglia.
  > - **Avvisi intelligenti**: scegli parole chiave e tag per ricevere solo le notifiche che contano davvero.
  > - **Sempre sincronizzata**: collega un account opzionale per mantenere allineati smartphone, tablet e widget desktop Windows.
  > - **Su misura per te**: modalità chiara e scura, 12 palette colori, dimensione del testo e font personalizzabili, articoli salvati offline.
  >
  > Gratis, pulita, senza banner né abbonamenti.

- **Banner Play Store incluso**  
  File pronto in formato ufficiale `1024×500` RGB senza trasparenza: `public/feature-graphic.png`.

---

## Screenshot consigliati per lo Store (in Dark Mode)

1. **«Le tue notizie, zero pubblicità»** — Schermata *Feed* con 2–3 articoli con foto.
2. **«I canali Telegram in un posto solo»** — Schermata *Telegram*.
3. **«Ti avvisa quando cala il prezzo»** — Scheda *Amazon* con grafico e calo in verde smeraldo.
4. **«Solo gli avvisi che contano»** — Schermata *Avvisi* con notifiche per tag.
5. **«Anche come widget su Windows»** — Smartphone e widget Windows affiancati (*«Sempre sincronizzati»*).
