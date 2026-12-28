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
    assert.match(account,/Account e dati/);
    assert.match(account,/Non collegato/);
    assert.match(account,/id="account-backup"/);
    assert.match(account,/Backup JSON/);
    assert.match(account,/Esporta OPML/);
    assert.match(account,/Importa JSON \/ OPML/);
    const privacySection=React.createElement(SettingsPrivacySection,{trackingEnabled:true,onToggleTracking:nop,readingSessionsCount:2,onClearStats:nop});
    const about=renderToStaticMarkup(React.createElement(SettingsAboutView,{installedVersion:'2.1.6',recordedErrorCount:0,onOpenBugReport:nop,onOpenDiagnostics:nop,onBack:nop,privacySection}));
    assert.match(about,/Informazioni e assistenza/);
    assert.match(about,/id="privacy-policy"/);
    assert.match(about,/href="\/privacy.html"/);
    assert.match(about,/id="reading-tracking"/);
    assert.doesNotMatch(about,/Backup JSON/);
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
