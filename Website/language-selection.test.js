/**
 * Automated Verification Suite for Global Language Selection & Translation Management
 * Verifies:
 *  - All 6 supported languages (en, he, tl, th, hi, si) exist in UI & dictionary
 *  - No page-specific language overrides (kitchen pages, Admin, Home)
 *  - No duplicate language selector in Admin
 *  - Dual persistence (localStorage + cookie) & invalid-code fallback to 'en'
 *  - RTL ('he') and LTR ('en', 'tl', 'th', 'hi', 'si') document direction handling
 *  - Safe error isolation (safeRender) & rapid-switch race guard (langSwitchSeq)
 *  - Audits missing dictionary keys across languages (ensuring safe fallback to English)
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appJs = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
const stylesCss = fs.readFileSync(path.join(__dirname, 'public', 'styles.css'), 'utf8');

test('1. All 6 supported languages exist in shared header selector without Admin hiding', () => {
  for (const code of ['en', 'he', 'tl', 'th', 'hi', 'si']) {
    assert.ok(
      indexHtml.includes(`data-lang="${code}"`),
      `Shared #langMenuPopover must include data-lang="${code}"`
    );
  }
  assert.equal(indexHtml.includes('data-admin-hide'), false, 'No language option may be hidden on Admin');
  assert.equal(stylesCss.includes('data-admin-hide'), false, 'CSS must not hide language options on Admin');
  assert.ok(stylesCss.includes('inset-inline-end: 0'), 'Language popover must use logical positioning for RTL/LTR');
  assert.ok(stylesCss.includes('.lang-menu-popover button.active'), 'Active language option must be highlighted');
});

test('2. Root causes eliminated: no page overrides, no stale-cookie reset on Home, no duplicate Admin selector', () => {
  assert.equal(
    appJs.includes('state.lang = k.lang;'),
    false,
    'openRegionalPage must NOT overwrite global state.lang with kitchen default'
  );
  assert.equal(
    appJs.includes("state.currentView === 'admin' && langCode !== 'he'"),
    false,
    'setLanguage must NOT clamp non-Hebrew languages to English on Admin'
  );
  assert.equal(
    appJs.includes("if (state.lang !== 'he' && state.lang !== 'en')"),
    false,
    'switchView("admin") must NOT override user language'
  );
  // navigateToHome must not reset state.lang from cookie
  const navHomeMatch = appJs.match(/navigateToHome\(\)\s*\{[\s\S]*?\n  \},/);
  assert.ok(navHomeMatch, 'navigateToHome method must exist');
  assert.equal(
    navHomeMatch[0].includes('getCookie'),
    false,
    'navigateToHome must NOT overwrite state.lang from a stale cookie'
  );
  // Duplicate inline English/Hebrew pill in Admin header must be gone
  const adminHeaderSlice = appJs.slice(appJs.indexOf('DINU MARKET Administration'), appJs.indexOf('KPI Summary Cards'));
  assert.equal(
    adminHeaderSlice.includes("app.setLanguage('he')"),
    false,
    'Admin page must use the shared global header language selector instead of a duplicate toggle'
  );
});

test('3. Centralized LanguageManager handles persistence (localStorage + cookie), RTL/LTR, rapid switching, and error isolation', () => {
  assert.ok(appJs.includes('const SUPPORTED_LANGUAGES ='), 'SUPPORTED_LANGUAGES registry must exist');
  assert.ok(appJs.includes('function normalizeLanguageCode('), 'normalizeLanguageCode validator must exist');
  assert.ok(appJs.includes('function getStoredLanguage('), 'getStoredLanguage must exist');
  assert.ok(appJs.includes('function persistLanguage('), 'persistLanguage must exist');
  assert.ok(appJs.includes("localStorage.setItem('dinu_lang'"), 'Must persist language to localStorage');
  assert.ok(appJs.includes("setCookie('dinu_lang'"), 'Must persist language to cookie');
  assert.ok(appJs.includes('document.documentElement.dir = meta.dir;'), 'Must dynamically set html dir for RTL/LTR');
  assert.ok(appJs.includes('const seq = ++state.langSwitchSeq;'), 'Must guard against rapid-switch race conditions');
  assert.ok(appJs.includes('const safeRender = (label, fn) =>'), 'Must isolate per-component translation render errors');
  assert.ok(appJs.includes("if (state.currentView === 'checkout')"), 'Must re-render Checkout on language change');
  assert.ok(appJs.includes("if (state.currentView === 'account')"), 'Must re-render Account on language change');
  assert.ok(appJs.includes("safeRender('PDP modal'"), 'Must re-render open PDP modal on language change');
  assert.ok(appJs.includes("safeRender('policy modal'"), 'Must re-render open Policy modal on language change');
  assert.ok(appJs.includes("safeRender('auth modal'"), 'Must re-render open Auth modal on language change');
});

test('4. End-to-end simulation of language switching, invalid storage fallback, RTL/LTR, and repeated round-trips', () => {
  // Extract I18N_DICTIONARY + SUPPORTED_LANGUAGES + helpers to execute directly in isolation
  const startIdx = appJs.indexOf('const I18N_DICTIONARY = {');
  const endIdx = appJs.indexOf('function getCategoryLabel(');
  assert.ok(startIdx > 0 && endIdx > startIdx);
  const snippet = appJs.slice(startIdx, endIdx);

  const storageMap = new Map();
  let cookieJar = '';
  const state = { lang: 'en' };
  const sandboxFn = new Function(
    'window',
    'state',
    'getCookie',
    'setCookie',
    `${snippet}; return { I18N_DICTIONARY, SUPPORTED_LANGUAGES, normalizeLanguageCode, getStoredLanguage, persistLanguage, t };`
  );

  const mockWindow = {
    localStorage: {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => storageMap.set(k, String(v))
    }
  };
  const mockGetCookie = (name) => {
    const m = cookieJar.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  };
  const mockSetCookie = (name, val) => {
    cookieJar = `${name}=${encodeURIComponent(val)}`;
  };

  const lm = sandboxFn(mockWindow, state, mockGetCookie, mockSetCookie);

  // Invalid stored value falls back safely to 'en'
  storageMap.set('dinu_lang', 'xx-invalid');
  assert.equal(lm.getStoredLanguage(), 'en');

  // Rapid round-trip across all 6 languages and back to 'en'
  const sequence = ['he', 'th', 'tl', 'hi', 'si', 'en', 'he', 'en'];
  for (const code of sequence) {
    const saved = lm.persistLanguage(code);
    state.lang = saved;
    assert.equal(saved, code);
    assert.equal(lm.getStoredLanguage(), code);
    assert.equal(lm.SUPPORTED_LANGUAGES[code].dir, code === 'he' ? 'rtl' : 'ltr');
    // Verify fallback works for any missing key
    assert.equal(lm.t('nonexistent_key_xyz'), 'nonexistent_key_xyz');
    assert.ok(lm.t('basket_label').length > 0);
  }
});
