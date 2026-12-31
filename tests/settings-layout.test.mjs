import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

test('account menu renders local backup even without an authenticated user and assistance renders privacy',async()=>{
  const server=await createServer({server:{middlewareMode:true},appType:'custom'});
  try{
    const {CloudSyncView}=await server.ssrLoadModule('/src/components/CloudSyncView.tsx');
    const {SettingsBackupSection}=await server.ssrLoadModule('/src/components/SettingsBackupSection.tsx');
    const {SettingsAboutView}=await server.ssrLoadModule('/src/components/SettingsAboutView.tsx');
    const {SettingsPrivacySection}=await server.ssrLoadModule('/src/components/SettingsPrivacySection.tsx');
    const nop=()=>{};
    const backupSection=React.createElement(SettingsBackupSection,{feeds:[],onExportBackup:nop,onImportBackupText:nop});
    const account=renderToStaticMarkup(React.createElement(CloudSyncView,{onBack:nop,authReady:true,user:null,emailVerified:false,status:'idle',autoSyncEnabled:false,indicators:{},backupSection}));
    assert.match(account,/Account e sincronizzazione/);
    assert.match(account,/Non collegato/);
    const indicators=renderToStaticMarkup(React.createElement(CloudSyncView,{
      onBack:nop,initialSection:'profile',authReady:true,user:{uid:'test-account',email:'test@example.invalid',emailVerified:true,providerData:[],metadata:{}},emailVerified:true,status:'synced',autoSyncEnabled:true,lastSyncedAt:'2026-12-31T12:00:00Z',indicators:{feeds:'synced',saved:'pending',telegram:'syncing',amazon:'error',tags:'unverified'},questStatus:'Sincronizzato'
    }));
    assert.match(indicators,/Siti RSS[\s\S]*?aria-label="Sincronizzato"/);
    assert.match(indicators,/Articoli salvati[\s\S]*?aria-label="Modifiche in attesa di sincronizzazione"/);
    assert.match(indicators,/Canali Telegram[\s\S]*?aria-label="Sincronizzazione in corso"/);
    assert.match(indicators,/Prodotti Amazon[\s\S]*?aria-label="Sincronizzazione non verificata: errore"/);
    assert.match(indicators,/Tag seguiti[\s\S]*?aria-label="Non ancora verificato"/);

    assert.match(account,/id="account-backup"/);
    assert.match(account,/Backup JSON/);
    assert.match(account,/Esporta OPML/);
    assert.match(account,/Importa JSON \/ OPML/);
    const privacySection=React.createElement(SettingsPrivacySection,{trackingEnabled:true,onToggleTracking:nop,readingSessionsCount:2,onClearStats:nop});
    const about=renderToStaticMarkup(React.createElement(SettingsAboutView,{installedVersion:'2.1.6',onBack:nop,privacySection}));
    assert.match(about,/Informazioni e privacy/);
    assert.match(about,/id="privacy-policy"/);
    assert.match(about,/href="\/privacy.html"/);
    assert.match(about,/id="reading-tracking"/);
    assert.doesNotMatch(about,/Backup JSON|Diagnostica e feedback|registro errori/);
    assert.doesNotMatch(about,/Segnalazione bug|Segnala un bug/);
  }finally{await server.close();}
});

test('appearance renders palette and theme but not legacy navigation controls',async()=>{
  const server=await createServer({server:{middlewareMode:true},appType:'custom'});
  try{
    const {SettingsView}=await server.ssrLoadModule('/src/components/SettingsView.tsx');
    const nop=()=>{};
    const markup=renderToStaticMarkup(React.createElement(SettingsView,{
      initialSubView:'appearance',theme:'light',onSetTheme:nop,onSetColorPalette:nop,
      navVisibility:{telegram:false,youtube:false,amazon:false},onUpdateNavVisibility:nop
    }));
    assert.match(markup,/id="appearance-theme"/);
    assert.match(markup,/id="appearance-palette"/);
    assert.doesNotMatch(markup,/appearance-navbar|Barra di navigazione|Nascondi Telegram dalla barra/);
  }finally{await server.close();}
});

test('diagnostics and direct bug reports are available with legacy channel preference',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  const storage=new Map();
  const nop=()=>{};
  globalThis.window={localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}};
  // Legacy report must remain available, but new reports don't include those old error logs.
  globalThis.localStorage=window.localStorage;
  try{
    const {AppUpdateView}=await server.ssrLoadModule('/src/components/AppUpdateView.tsx');
    const {BugReportView}=await server.ssrLoadModule('/src/components/BugReportView.tsx');
    const {SettingsView}=await server.ssrLoadModule('/src/components/SettingsView.tsx');
    const {saveUpdateChannel}=await server.ssrLoadModule('/src/lib/updateChannel.ts');
    const {saveBugReport,readBugReports}=await server.ssrLoadModule('/src/lib/errorLogger.ts');
    const legacy={id:'old',createdAt:'2026-12-01T10:00:00Z',category:'Altro',description:'Report precedente',attachedErrorsCount:1,diagnosticText:'Report locale storico'};
    storage.set('sfoglia_bug_reports_v1',JSON.stringify([legacy]));
    storage.set('sfoglia_error_logs_v1',JSON.stringify([{id:'err_old',timestamp:'2026-12-01T10:00:00Z',source:'runtime',message:'Vecchio log privato'}]));
    for(const channel of ['stable','beta']){
      assert.equal(saveUpdateChannel(channel),channel==='stable');
      const updates=renderToStaticMarkup(React.createElement(AppUpdateView,{onBack:nop}));
      assert.doesNotMatch(updates,/Diagnostica/);
      assert.doesNotMatch(updates,/Canale di aggiornamento|Strumenti Beta/);
      const menu=renderToStaticMarkup(React.createElement(SettingsView,{initialSubView:'main',theme:'light',notificationHistory:[]}));
      assert.equal((menu.match(/Diagnostica/g)||[]).length,1);
      assert.match(menu,/Account e sincronizzazione[\s\S]*Preferenze[\s\S]*App e dispositivo[\s\S]*Supporto[\s\S]*Diagnostica/);
      assert.equal((menu.match(/Segnala un bug/g)||[]).length,1);
      assert.match(menu,/aria-label="Cerca impostazioni" aria-expanded="false"/);
      assert.doesNotMatch(menu,/type="search"/);
      assert.doesNotMatch(menu,/Feed e notifiche/);
      assert.match(menu,/Preferenze feed/);
      assert.match(menu,/Tag e notifiche/);
      assert.match(menu,/Archiviazione/);
      assert.doesNotMatch(menu,/Prestazioni e spazio|Prestazioni e batteria/);
      const device=renderToStaticMarkup(React.createElement(SettingsView,{initialSubView:'dataPrivacy',theme:'light',feeds:[],articles:[]}));
      assert.match(device,/Archiviazione/);
      assert.doesNotMatch(device,/Profilo energetico/);
      const report=renderToStaticMarkup(React.createElement(BugReportView,{onBack:nop,user:null,emailVerified:false}));
      assert.match(report,/Non serve un account FeedMiao/);
      assert.match(report,/Invia segnalazione/);
      assert.match(report,/Report precedente/);
      assert.doesNotMatch(report,/Accedi al tuo account|Verifica email|Registro errori|Vecchio log privato|Allega gli errori|Segnalazioni ricevute/);
    }
    const saved=saveBugReport({category:'Altro',description:'Nuovo',draftText:'Testo della bozza'});
    assert.equal(saved.attachedErrorsCount,0);
    assert.equal(saved.diagnosticText,'Testo della bozza');
    assert.deepEqual(readBugReports().find(r=>r.id==='old'),legacy);
    saveUpdateChannel('stable');
    const stale=renderToStaticMarkup(React.createElement(SettingsView,{initialSubView:'diagnostics',theme:'light',notificationSettings:{autoRefreshMinutes:0,backgroundEnabled:false}}));
    assert.match(stale,/Invia diagnostica periodica/);
    assert.match(stale,/Solo su Wi-Fi/);
    assert.doesNotMatch(stale,/Esporta report diagnostico|Esamina e invia report|data-diagnostic-panel|RAM processo Android|Registro errori/);
  }finally{delete globalThis.localStorage;delete globalThis.window;await server.close();}
});
