# Canali di FeedMiao

Un solo codice condiviso; Alpha → Beta → Stabile (main). Il diritto Premium è indipendente dai canali. Non pubblicare funzioni sperimentali sulla Stabile senza collaudo e autorizzazione.

| Canale | Ramo | Package Android | Funzioni iniziali |
|---|---|---|---|
| Alpha | alpha | app.sfoglia.rss.premium | Quest + anteprima uovo/album Premium, MiaoLab |
| Beta | beta | app.sfoglia.rss.beta | Quest base, sfide e avatar; niente uovo, album o MiaoLab |
| Stabile | main | app.sfoglia.rss | Ultima versione pubblica; Quest solo dopo i test |

Il package Alpha mantiene quello della precedente Premium Beta per preservare l'installazione e i dati. Beta parte con dati locali indipendenti. Le nuove regole Firebase non sono distribuite. Il vecchio ramo premium-beta e i tag precedenti restano archivio; non usarli per nuove release.

Prima di promuovere da Alpha a Beta: test automatici, test su telefono, disabilitare le anteprime. Prima di promuovere Beta in main: verificare flag stabili, metadati e versionCode, gestione account/cancellazione, sicurezza e regressioni. Non copiare le funzionalità di monetizzazione nel canale gratuito. La Premium commerciale non è una quarta app: sarà un entitlement verificato lato server.
