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

test('settings search covers all 10 categories and submenu items with accent-insensitive queries', () => {
  const categories = new Set(SETTINGS_SEARCH_CATALOG.map((item) => item.categoryLabel));
  assert.equal(categories.size, 10);

  assert.deepEqual(searchSettingsCatalog('   '), []);

  const amoledHits = searchSettingsCatalog('AMOLED');
  assert.ok(amoledHits.some((h) => h.target === 'appearance'));

  const densityHits = searchSettingsCatalog('densità');
  assert.ok(densityHits.some((h) => h.target === 'reading'));

  const opmlHits = searchSettingsCatalog('opml');
  assert.ok(opmlHits.some((h) => h.target === 'dataPrivacy'));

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
      (h) => h.target === 'stats' && h.categoryLabel === 'Statistiche di lettura'
    )
  );

  const wifiHits = searchSettingsCatalog('wi-fi');
  assert.ok(
    wifiHits.some((h) => h.target === 'performance' && h.performanceSection === 'updates')
  );

  const bgHits = searchSettingsCatalog('app chiusa');
  assert.ok(
    bgHits.some((h) => h.target === 'performance' && h.performanceSection === 'updates')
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
    feedOrgHits.some((h) => h.target === 'reading' && h.readingSection === 'feedOrg')
  );

  const mutedHits = searchSettingsCatalog('parole da escludere');
  assert.ok(
    mutedHits.some((h) => h.target === 'reading' && h.readingSection === 'muted')
  );

  const widgetHits = searchSettingsCatalog('widget');
  assert.ok(widgetHits.some((h) => h.target === 'widget'));

  const bugHits = searchSettingsCatalog('bug');
  assert.ok(bugHits.some((h) => h.target === 'bugReport'));
});
