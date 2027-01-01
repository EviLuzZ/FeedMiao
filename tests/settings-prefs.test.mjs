import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FEED_DENSITY_OPTIONS,
  SETTINGS_SEARCH_CATALOG,
  loadAmoledEnabled,
  loadFeedDensity,
  searchSettingsCatalog,
} from '../src/lib/settingsPrefs.ts';

test('feed density exposes all 3 editorial density options and safe SSR defaults', () => {
  assert.deepEqual(
    FEED_DENSITY_OPTIONS.map((o) => o.id),
    ['compact', 'standard', 'large']
  );
  assert.equal(loadFeedDensity(), 'standard');
  assert.equal(loadAmoledEnabled(), false);
});

test('settings search covers all current categories and submenu items with accent-insensitive queries', () => {
  const categories = new Set(SETTINGS_SEARCH_CATALOG.map((item) => item.categoryLabel));
  assert.deepEqual([...categories].sort(),['Aspetto e lettura','Preferenze feed','Tag e notifiche','Widget','Fonti','Account e sincronizzazione','Archiviazione','Oggi','Preferenze','Informazioni e privacy','Aggiornamento app','Supporto'].sort());
  assert.equal(searchSettingsCatalog('diagnostica')[0].target,'diagnostics');
  assert.ok(searchSettingsCatalog('meteo').some(h=>h.target==='weather'));
  assert.equal(searchSettingsCatalog('diagnostica')[0].categoryLabel,'Supporto');

  assert.deepEqual(searchSettingsCatalog('   '), []);

  const amoledHits = searchSettingsCatalog('AMOLED');
  assert.ok(amoledHits.some((h) => h.target === 'appearance'));

  const densityHits = searchSettingsCatalog('densità');
  assert.ok(densityHits.some((h) => h.target === 'reading'));

  const opmlHits = searchSettingsCatalog('opml');
  assert.ok(opmlHits.some((h) => h.target === 'cloud' && h.anchorId === 'account-backup'));

  const cacheHits = searchSettingsCatalog('cache');
  assert.ok(cacheHits.some((h) => h.target === 'dataPrivacy'));

  const deleteAccountHits = searchSettingsCatalog('elimina account');
  assert.ok(
    deleteAccountHits.some(
      (h) => h.target === 'cloud' && h.accountSection === 'delete'
    )
  );

  const devicesHits = searchSettingsCatalog('dispositivi');
  assert.ok(
    devicesHits.some(
      (h) => h.target === 'cloud' && h.accountSection === 'devices'
    )
  );

  const statsHits = searchSettingsCatalog('statistiche');
  assert.ok(
    statsHits.some(
      (h) => h.target === 'stats' && h.categoryLabel === 'Oggi'
    )
  );

  const wifiHits = searchSettingsCatalog('wi-fi');
  assert.ok(
    wifiHits.some((h) => h.target === 'notifications' && h.anchorId === 'notification-background')
  );

  const bgHits = searchSettingsCatalog('app chiusa');
  assert.ok(
    bgHits.some((h) => h.target === 'notifications' && h.anchorId === 'notification-background')
  );

  const tagsHits = searchSettingsCatalog('argomenti seguiti');
  assert.ok(
    tagsHits.some((h) => h.target === 'notifications' && h.notificationSection === 'tags')
  );

  const digestHits = searchSettingsCatalog('digest');
  assert.ok(
    digestHits.some((h) => h.target === 'notifications' && h.notificationSection === 'digest')
  );

  const feedOrgHits = searchSettingsCatalog('organizzazione feed');
  assert.ok(
    feedOrgHits.some((h) => h.target === 'feedPreferences')
  );

  const mutedHits = searchSettingsCatalog('parole da escludere');
  assert.ok(
    mutedHits.some((h) => h.target === 'feedPreferences')
  );

  const widgetHits = searchSettingsCatalog('widget');
  assert.ok(widgetHits.some((h) => h.target === 'widget'));

  const bugHits = searchSettingsCatalog('bug');
  assert.ok(bugHits.some((h) => h.target === 'bugReport'));
});

test('separates foreground refresh, background, app updates and local statistics', () => {
  assert.ok(searchSettingsCatalog('aggiornamento automatico').some(h => h.target === 'feedPreferences'));
  assert.ok(searchSettingsCatalog('aggiornamento app').some(h => h.target === 'updates'));
  assert.ok(searchSettingsCatalog('azzera statistiche').some(h => h.target === 'about'));
  assert.ok(searchSettingsCatalog('canali youtube').some(h => h.target === 'sources' && h.sourceTab === 'youtube'));
  assert.ok(!searchSettingsCatalog('prodotti amazon').some(h => h.target === 'sources' && h.sourceTab === 'amazon'));
});

test('backup and privacy search results reach the new account and assistance anchors',()=>{
  assert.ok(searchSettingsCatalog('backup').some(h=>h.target==='cloud'&&h.anchorId==='account-backup'));
  assert.ok(searchSettingsCatalog('privacy').some(h=>h.target==='about'&&h.anchorId==='privacy-policy'));
  assert.ok(searchSettingsCatalog('azzera statistiche').some(h=>h.target==='about'&&h.anchorId==='reading-tracking'));
});

test('obsolete navigation setting is not searchable; appearance palette and theme still are',()=>{
  assert.ok(!SETTINGS_SEARCH_CATALOG.some(h=>h.id==='appearance-navbar'||h.anchorId==='appearance-navbar'));
  assert.ok(!searchSettingsCatalog('barra di navigazione').some(h=>h.target==='appearance'));
  assert.ok(searchSettingsCatalog('palette').some(h=>h.anchorId==='appearance-palette'));
});
