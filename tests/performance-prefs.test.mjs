import assert from 'node:assert/strict';
import test from 'node:test';

import {
  POWER_PROFILES,
  PROTECTED_USER_STORAGE_KEYS,
  SAFE_CACHE_STORAGE_KEYS,
  applyPowerProfileToNotificationSettings,
  describeStandbyBucketIt,
  detectMatchingPowerProfile,
  shouldAutoLoadImages,
} from '../src/lib/performancePrefs.ts';
import { DEFAULT_NOTIFICATION_SETTINGS } from '../src/lib/notifications.ts';

test('power profiles apply expected intervals and image policies', () => {
  assert.equal(POWER_PROFILES.length, 3);

  const saverNotif = applyPowerProfileToNotificationSettings(DEFAULT_NOTIFICATION_SETTINGS, 'saver');
  assert.equal(saverNotif.backgroundIntervalMinutes, 60);
  assert.equal(saverNotif.backgroundWifiOnly, true);
  assert.equal(saverNotif.autoRefreshMinutes, 0);
  assert.equal(detectMatchingPowerProfile(saverNotif, 'on-demand'), 'saver');

  const balancedNotif = applyPowerProfileToNotificationSettings(DEFAULT_NOTIFICATION_SETTINGS, 'balanced');
  assert.equal(balancedNotif.backgroundIntervalMinutes, 30);
  assert.equal(balancedNotif.backgroundWifiOnly, false);
  assert.equal(balancedNotif.autoRefreshMinutes, 10);
  assert.equal(detectMatchingPowerProfile(balancedNotif, 'wifi-only'), 'balanced');

  const reactiveNotif = applyPowerProfileToNotificationSettings(DEFAULT_NOTIFICATION_SETTINGS, 'reactive');
  assert.equal(reactiveNotif.backgroundIntervalMinutes, 15);
  assert.equal(reactiveNotif.backgroundWifiOnly, false);
  assert.equal(reactiveNotif.autoRefreshMinutes, 5);
  assert.equal(detectMatchingPowerProfile(reactiveNotif, 'always'), 'reactive');
});

test('image loading policy respects connection type and on-demand mode', () => {
  const wifiNet = { online: true, isMetered: false, transport: 'wifi', saveData: false };
  const cellularNet = { online: true, isMetered: true, transport: 'cellular', saveData: false };
  const saveDataWifi = { online: true, isMetered: true, transport: 'wifi', saveData: true };
  const offlineNet = { online: false, isMetered: true, transport: 'offline', saveData: false };

  assert.equal(shouldAutoLoadImages('on-demand', wifiNet), false);
  assert.equal(shouldAutoLoadImages('wifi-only', wifiNet), true);
  assert.equal(shouldAutoLoadImages('wifi-only', cellularNet), false);
  assert.equal(shouldAutoLoadImages('wifi-only', saveDataWifi), false);
  assert.equal(shouldAutoLoadImages('always', cellularNet), true);
  assert.equal(shouldAutoLoadImages('always', offlineNet), false);
});

test('safe cache keys never overlap protected favorites or offline archive keys', () => {
  const protectedSet = new Set(PROTECTED_USER_STORAGE_KEYS);
  for (const cacheKey of SAFE_CACHE_STORAGE_KEYS) {
    assert.equal(
      protectedSet.has(cacheKey),
      false,
      `Protected key ${cacheKey} must never be included in SAFE_CACHE_STORAGE_KEYS`
    );
  }
  assert.ok(protectedSet.has('feedmiao_saved_articles_v1'));
  assert.ok(protectedSet.has('feedmiao_article_archive_v1'));
});

test('standby bucket description classifies active, rare, and restricted states', () => {
  assert.equal(describeStandbyBucketIt(10).severity, 'ok');
  assert.equal(describeStandbyBucketIt(40).severity, 'warn');
  assert.equal(describeStandbyBucketIt(45).severity, 'bad');
  assert.equal(describeStandbyBucketIt(null).label, 'Non rilevabile');
});
