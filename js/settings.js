import { load, save, KEYS } from './storage.js';

const DEFAULTS = Object.freeze({
  schemaVersion: 1,
  cooldownMin: 10, // 同じ場所を再通知するまでの最短間隔（分）
});

const stored = load(KEYS.SETTINGS, {});
let data = { ...DEFAULTS, ...(stored && typeof stored === 'object' ? stored : {}) };

export const settings = {
  get(key) {
    return data[key];
  },
  set(key, value) {
    data = { ...data, [key]: value };
    save(KEYS.SETTINGS, data);
  },
};
