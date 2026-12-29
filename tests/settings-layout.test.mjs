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
    const account=renderToStaticMarkup(React.createElement(CloudSyncView,{onBack:nop,authReady:true,user:null,emailVerified:false,status:'idle',autoSyncEnabled:false,counts:{},backupSection}));
    assert.match(account,/Account e sincronizzazione/);
    assert.match(account,/Non collegato/);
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
      assert.doesNotMatch(updates,/Diagnostica avanzata/);
      assert.doesNotMatch(updates,/Canale di aggiornamento|Strumenti Beta/);
      const menu=renderToStaticMarkup(React.createElement(SettingsView,{initialSubView:'main',theme:'light',notificationHistory:[]}));
      assert.equal((menu.match(/Diagnostica avanzata/g)||[]).length,1);
      assert.match(menu,/Account e sincronizzazione[\s\S]*Preferenze[\s\S]*App e dispositivo[\s\S]*Supporto[\s\S]*Diagnostica avanzata/);
      assert.equal((menu.match(/Segnala un bug/g)||[]).length,1);
      assert.match(menu,/aria-label="Cerca impostazioni" aria-expanded="false"/);
      assert.doesNotMatch(menu,/type="search"/);
      assert.match(menu,/Feed e notifiche/);
      assert.match(menu,/Prestazioni e spazio/);
      const news=renderToStaticMarkup(React.createElement(SettingsView,{initialSubView:'newsMenu',theme:'light'}));
      assert.match(news,/Preferenze feed/);
      assert.match(news,/Notifiche/);
      const device=renderToStaticMarkup(React.createElement(SettingsView,{initialSubView:'deviceMenu',theme:'light'}));
      assert.match(device,/Prestazioni/);
      assert.match(device,/Archiviazione/);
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
    const stale=renderToStaticMarkup(React.createElement(SettingsView,{initialSubView:'diagnostics',theme:'light',diagnosticSourceCounts:{rss:0,telegram:0,youtube:0,amazon:0},notificationSettings:{autoRefreshMinutes:0,backgroundEnabled:false}}));
    assert.match(stale,/Esporta report diagnostico/);
    assert.match(stale,/Esamina e invia report/);
    const panels=stale.match(/<details[^>]*data-diagnostic-panel[^>]*>/g)||[];
    assert.equal(panels.length,9);
    for(const panel of panels){
      assert.match(panel,/name="feedmiao-diagnostic-panels"/);
      assert.doesNotMatch(panel,/\bopen(?:=|\s|>)/);
    }
    for(const title of ['Invio automatico','Fonti e aggiornamenti','Rete','Memoria e cache','Immagini','Fluidità e avvio','Background e batteria','Sincronizzazione','Registro errori','RAM processo Android','Richieste di contenuti','Errori tecnici recenti']){
      assert.ok(stale.includes(title),title);
    }
  }finally{delete globalThis.localStorage;delete globalThis.window;await server.close();}
});
