<div align="center">
  <img src="public/feature-graphic.png" alt="FeedMiao — News, Telegram, Prezzi Amazon" width="100%" />

  <br /><br />

  <h1>FeedMiao</h1>
  <p><strong>Le tue notizie. I tuoi interessi. Tutto in un unico posto.</strong></p>
  <p>RSS · Telegram · YouTube · Prezzi Amazon</p>
  <p>Gratuita, senza pubblicità e senza profilazione pubblicitaria.</p>

  <p><a href="https://github.com/EviLuzZ/FeedMiao/releases/latest"><strong>⬇ Scarica FeedMiao per Android</strong></a></p>
  <p><strong>Versione stabile: 2.9.6</strong> · APK firmato · Smartphone e tablet</p>
  <p><a href="https://github.com/EviLuzZ/FeedMiao/releases">Note di rilascio</a> · <a href="#privacy-e-dati">Privacy</a> · <a href="#assistenza">Assistenza</a></p>
</div>

---

## Tutto ciò che segui, senza distrazioni

FeedMiao riunisce in una sola app le notizie dei tuoi siti preferiti, i post dei canali Telegram pubblici, i video dei canali YouTube che segui e i prodotti Amazon di cui vuoi monitorare il prezzo. Scegli tu le fonti e gli argomenti, senza che un algoritmo pubblicitario decida cosa mostrarti.

## Funzionalità

| | |
| --- | --- |
| **📰 RSS e Atom** | Segui i tuoi siti, organizza le fonti e usa la ricerca unificata. |
| **✈️ Telegram** | Leggi i canali pubblici e filtra i post con i tag che ti interessano. |
| **▶️ YouTube** | Ricevi gli aggiornamenti dei canali seguiti e apri i video. |
| **🛍️ Prezzi Amazon** | Monitora prodotti, consulta lo storico dei prezzi e imposta avvisi di ribasso. |
| **☀️ Oggi** | Una schermata modulare con notizie in evidenza, riepiloghi e MiaoMeteo facoltativo. Scegli quali moduli mostrare e in quale ordine. |
| **🔖 Lettura** | Salva gli articoli, usa i gesti rapidi, personalizza il testo e consulta le statistiche di lettura. |
| **🔔 Avvisi** | Parole chiave, tag, digest giornaliero e notifiche configurabili. |
| **🎨 Personalizzazione** | Tema chiaro o scuro, palette personali, MiaoAvatar e widget Android. |
| **☁️ Account facoltativo** | Accesso con email o Google e sincronizzazione dei dati supportati tra dispositivi. |
| **📁 Backup** | Esporta e ripristina i dati in JSON e gestisci le fonti tramite OPML. |

## Novità della versione 2.9.6

**Compattezza e stabilità**

- Schermata Oggi e Feed più compatti e ordinati.
- Nuovo selettore dei colori con anteprima e codice HEX.
- Esportazioni di backup, OPML, palette e report bug tramite il selettore file nativo di Android.
- Sincronizzazione delle statistiche di lettura con l'account, con deduplicazione delle sessioni e gestione delle cancellazioni.
- Migliorata la compatibilità degli indirizzi RSS, preservando le fonti esistenti.
- Ulteriori controlli di stabilità e compatibilità degli aggiornamenti.

[Leggi le note complete della 2.9.6](https://github.com/EviLuzZ/FeedMiao/releases/tag/v2.9.6) · [Storico delle release](https://github.com/EviLuzZ/FeedMiao/releases)

## Download e aggiornamenti

| Piattaforma | Stato |
| --- | --- |
| Android — smartphone e tablet | ✅ Disponibile |
| Desktop | 🚧 Progetto in fase di sviluppo, non ancora disponibile come nuova app stabile |

1. Apri la [pagina dell'ultima release](https://github.com/EviLuzZ/FeedMiao/releases/latest).
2. Scarica il file APK e aprilo sul dispositivo Android.
3. Se richiesto, autorizza l'installazione da quella fonte.

Se hai già FeedMiao, puoi controllare gli aggiornamenti direttamente dalle impostazioni dell'app. Prima di un aggiornamento importante, è consigliato esportare un backup JSON.

## Privacy e dati

- Account non obbligatorio per utilizzare le funzionalità locali.
- Nessuna pubblicità o profilazione pubblicitaria.
- Sincronizzazione cloud facoltativa tramite Firebase.
- Diagnostica periodica e segnalazione automatica degli arresti anomali solo su consenso, revocabile dalle impostazioni.
- Meteo e località facoltativi, senza localizzazione continua in background.
- Esportazione e cancellazione dei propri dati disponibili nelle impostazioni. Lo storico di lettura meno recente può rimanere solo in locale quando viene raggiunto il limite cloud.

[Informativa sulla privacy (IT/EN)](public/privacy.html) · [Informazioni sulla cancellazione dell'account](delete-account.html)

## Assistenza

Hai trovato un bug o vuoi suggerire una funzionalità?

- [Apri una segnalazione su GitHub](https://github.com/EviLuzZ/FeedMiao/issues).
- Scrivi a [feedmiao@gmail.com](mailto:feedmiao@gmail.com).
- Dall'app puoi inviare un report bug dalla sezione di assistenza.

Indica la versione di FeedMiao, il dispositivo e i passaggi per riprodurre il problema. Non includere dati personali.

## Sviluppo

Per chi lavora al progetto, i controlli principali sono:

```bash
node --test tests/*.test.mjs
npm run lint
```

Le note storiche delle versioni precedenti sono consultabili nelle [release](https://github.com/EviLuzZ/FeedMiao/releases) e nella [cartella delle note di rilascio](release-notes/).

---

<div align="center">
  <strong>FeedMiao — Meno rumore, più ciò che ti interessa.</strong><br />
  Sviluppato da <a href="https://github.com/EviLuzZ">EviLuzZ</a>.
</div>
