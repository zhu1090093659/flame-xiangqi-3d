import test from 'node:test';
import assert from 'node:assert/strict';
import pkg from '../../package.json';
import { APP_VERSION, RELEASE_NOTES } from './changelog';
import { clampVolume, DEFAULT_AUDIO_SETTINGS, soundEngine } from './soundEngine';

test('APP_VERSION matches package.json and latest release note entry', () => {
  assert.equal(APP_VERSION, '0.1.1');
  assert.equal(pkg.version, APP_VERSION);
  assert.ok(RELEASE_NOTES.length >= 2);
  assert.equal(RELEASE_NOTES[0].version, APP_VERSION);
  for (const entry of RELEASE_NOTES) {
    assert.ok(entry.date.length === 10);
    assert.ok(entry.headline.trim().length > 0);
    assert.ok(entry.changes.length > 0);
  }
});

test('soundEngine clamps and updates independent master/BGM/SFX volumes and resets cleanly', () => {
  assert.equal(clampVolume(Number.NaN, 0.5), 0.5);
  assert.equal(clampVolume(-0.4), 0);
  assert.equal(clampVolume(1.7), 1);
  assert.equal(clampVolume(0.456), 0.46);

  soundEngine.setMasterVolume(0.4);
  soundEngine.setBgmVolume(0.25);
  soundEngine.setSfxVolume(0.6);
  soundEngine.setMuted(true);
  assert.equal(soundEngine.getMasterVolume(), 0.4);
  assert.equal(soundEngine.getBgmVolume(), 0.25);
  assert.equal(soundEngine.getSfxVolume(), 0.6);
  assert.equal(soundEngine.isMuted(), true);

  const reset = soundEngine.resetSettings();
  assert.deepEqual(reset, DEFAULT_AUDIO_SETTINGS);
});
