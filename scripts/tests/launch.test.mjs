import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';

import { Window } from 'happy-dom';

const publicRoot = new URL('../../public/', import.meta.url);
const pageURL = 'https://thenota.app/';
const pageHTML = readFileSync(new URL('launch.html', publicRoot), 'utf8');
const menuScript = readFileSync(new URL('launch/site.js', publicRoot), 'utf8');

function createWindow(t, url) {
  const window = new Window({
    url,
    settings: {
      // Evaluate only this repository's script; never load remote page resources.
      enableJavaScriptEvaluation: true,
      suppressInsecureJavaScriptEnvironmentWarning: true,
      disableJavaScriptFileLoading: true,
      disableCSSFileLoading: true,
      disableIframePageLoading: true,
    },
  });
  t.after(() => window.happyDOM.close());
  return window;
}

function createPage(t, { runScript = true, omit } = {}) {
  const window = createWindow(t, pageURL);
  window.document.write(pageHTML);
  if (omit) window.document.querySelector(omit).remove();
  if (runScript) window.eval(menuScript);
  return {
    window,
    document: window.document,
    toggle: window.document.querySelector('.menu-toggle'),
    navigation: window.document.querySelector('#navigation'),
  };
}

void test('home page distinguishes local use, sync and mobile availability', t => {
  const { document } = createPage(t);
  const ownership = document
    .querySelector('.ownership-columns')
    .textContent.replace(/\s+/g, ' ');
  const faq = document
    .querySelector('.faq-list')
    .textContent.replace(/\s+/g, ' ');
  assert.match(ownership, /Nota Cloud is in testing/);
  assert.match(ownership, /1 GB of free encrypted storage/);
  assert.match(faq, /No account is needed to write/);
  assert.match(faq, /sign in by email or Google/);
  assert.match(faq, /Android beta APK/);
  assert.match(faq, /Nota for iOS is coming soon to iPhone and iPad/);
  assert.match(faq, /Sync shares edits and deletions/);
  assert.match(faq, /With account unlock, Nota Cloud can decrypt/);
  assert.match(faq, /even after a password reset/);
  assert.match(faq, /older private vault, pair with an unlocked device/);
  assert.match(faq, /original password, sync passphrase or recovery key/);
  assert.doesNotMatch(
    document.body.textContent,
    /Sync Plus|upgrade plan|subscribe now|end-to-end encrypted/i
  );
});

void test('old signup links show iOS availability without collecting email', t => {
  const window = createWindow(t, pageURL + 'testers/#confirm=old-link');
  const { document } = window;
  const html = readFileSync(new URL('testers/index.html', publicRoot), 'utf8');
  document.write(html);
  assert.match(document.querySelector('main').textContent, /Nota for iOS/);
  assert.ok(document.querySelector('main a[href="/"]'));
  assert.equal(
    document.querySelector('form, input, script, [data-signup-url]'),
    null
  );
  assert.doesNotMatch(html, /Android|Google Play|script\.google\.com/i);
});

void test('privacy notice explains automatic sync and both recovery modes', () => {
  const privacy = readFileSync(
    new URL('privacy.html', publicRoot),
    'utf8'
  ).replace(/\s+/g, ' ');
  assert.match(privacy, /signing in can start syncing a copy/);
  assert.match(privacy, /keeps other local notes separate/);
  assert.match(privacy, /Nota Cloud manages a key that can decrypt/);
  assert.match(privacy, /even after a password reset/);
  assert.match(privacy, /A password reset alone cannot open a private vault/);
  assert.match(privacy, /recovery key safe, or pair with an unlocked device/);
  assert.match(privacy, /id="delete-account">Delete your Nota Cloud account/);
  assert.match(
    privacy,
    /mailto:privacy@madcode.ai\?subject=Delete%20my%20Nota/
  );
  assert.match(privacy, /Permanently delete account/);
  assert.match(privacy, /We keep database backups for seven days/);
  assert.match(
    privacy,
    /encrypted copy of a file for seven days after you replace or delete it/
  );
  assert.match(privacy, /files removed when you delete your account/);
  assert.match(privacy, /eligible for permanent deletion/);
  assert.match(privacy, /additional time to remove them/);
});

function assertMenuState(toggle, navigation, open) {
  assert.equal(toggle.getAttribute('aria-expanded'), String(open));
  assert.equal(
    toggle.getAttribute('aria-label'),
    open ? 'Close navigation' : 'Open navigation'
  );
  assert.equal(navigation.dataset.open, String(open));
}

void test('opening the menu moves focus to its first navigation link', t => {
  const { document, toggle, navigation } = createPage(t);
  assert.equal(document.documentElement.classList.contains('js-ready'), true);
  toggle.focus();
  toggle.click();
  assertMenuState(toggle, navigation, true);
  assert.equal(document.activeElement, navigation.querySelector('a'));
});

void test('closing the menu returns focus from a navigation link to the toggle', t => {
  const { document, toggle, navigation } = createPage(t);
  toggle.click();
  navigation.querySelector('a').focus();
  toggle.click();
  assertMenuState(toggle, navigation, false);
  assert.equal(document.activeElement, toggle);
});

void test('Escape closes an open menu and returns focus to the toggle', t => {
  const { window, document, toggle, navigation } = createPage(t);
  toggle.click();
  navigation.querySelector('a').focus();
  document.dispatchEvent(
    new window.KeyboardEvent('keydown', { key: 'Escape' })
  );
  assertMenuState(toggle, navigation, false);
  assert.equal(document.activeElement, toggle);
});

void test('Escape does not steal focus when the menu is already closed', t => {
  const { window, document, toggle } = createPage(t);
  const download = document.querySelector('.header-download');
  download.focus();
  document.dispatchEvent(
    new window.KeyboardEvent('keydown', { key: 'Escape' })
  );
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(document.activeElement, download);
});

void test('clicking a nested navigation link element closes the menu and restores focus', t => {
  const { document, toggle, navigation } = createPage(t);
  const link = navigation.querySelector('a');
  const label = document.createElement('span');
  label.textContent = link.textContent;
  link.replaceChildren(label);
  toggle.click();
  link.focus();
  label.click();
  assertMenuState(toggle, navigation, false);
  assert.equal(document.activeElement, toggle);
});

void test('clicking navigation space leaves the menu open', t => {
  const { toggle, navigation } = createPage(t);
  toggle.click();
  navigation.click();
  assertMenuState(toggle, navigation, true);
});

for (const omit of ['.menu-toggle', '#navigation']) {
  void test(`the script tolerates a page without ${omit}`, t => {
    const { document } = createPage(t, { omit });
    assert.equal(
      document.documentElement.classList.contains('js-ready'),
      false
    );
  });
}

void test('navigation links remain available before JavaScript initializes', t => {
  const { document, navigation } = createPage(t, { runScript: false });
  assert.equal(document.documentElement.classList.contains('js-ready'), false);
  assert.equal(navigation.hidden, false);
  assert.equal(navigation.hasAttribute('inert'), false);
  assert.notEqual(navigation.getAttribute('aria-hidden'), 'true');
  assert.ok(navigation.querySelector('a[href="#meetings"]'));
  assert.ok(navigation.querySelector('a[href="#notes"]'));
  assert.ok(navigation.querySelector('a[href="#ai"]'));
});

void test('capture block toggles its demo recording state without media access', t => {
  const { document } = createPage(t);
  const button = document.querySelector('[data-record-demo]');
  const card = document.querySelector('[data-capture-card]');
  const status = document.querySelector('[data-capture-status]');
  const label = document.querySelector('[data-record-label]');

  assert.ok(button);
  assert.ok(card);
  assert.ok(status);
  assert.ok(label);
  assert.equal(button.getAttribute('aria-pressed'), 'false');
  assert.equal(button.getAttribute('aria-label'), 'Play recording demo');
  assert.equal(button.getAttribute('aria-describedby'), 'capture-disclaimer');
  assert.equal(card.dataset.state, 'ready');
  assert.equal(status.textContent, 'Ready');

  button.click();
  assert.equal(button.getAttribute('aria-pressed'), 'true');
  assert.equal(button.getAttribute('aria-label'), 'Stop recording demo');
  assert.equal(card.dataset.state, 'recording');
  assert.equal(status.textContent, 'Recording');
  assert.equal(label.textContent, 'Stop demo');

  button.click();
  assert.equal(button.getAttribute('aria-pressed'), 'false');
  assert.equal(button.getAttribute('aria-label'), 'Play recording demo');
  assert.equal(card.dataset.state, 'ready');
  assert.equal(status.textContent, 'Ready');
  assert.equal(label.textContent, 'Record');
});

void test('desktop links and Android APK are available before scripts load', t => {
  const { document } = createPage(t, { runScript: false });
  const downloadLinks = [...document.querySelectorAll('a.button')].filter(
    link => link.textContent.trim().startsWith('Download')
  );

  assert.equal(downloadLinks.length, 1);
  assert.equal(downloadLinks[0].getAttribute('href'), '/download');
  const groups = document.querySelectorAll('.platform-actions');
  assert.equal(groups.length, 2);
  for (const group of groups) {
    assert.equal(group.getAttribute('role'), 'group');
    assert.equal(group.querySelectorAll('a').length, 4);
    const apk = group.querySelector('a[download]');
    assert.equal(apk.textContent.trim(), 'Android beta APK');
    for (const [platform, label, href] of [
      ['macos', 'macOS', '/download/'],
      ['windows', 'Windows', '/download/'],
      ['linux', 'Linux', '/download/#linux'],
    ]) {
      const link = group.querySelector(`[data-platform="${platform}"]`);
      assert.equal(link.textContent.trim(), label);
      assert.equal(link.getAttribute('href'), href);
      assert.equal(link.querySelector('img').getAttribute('alt'), '');
    }
  }
});

void test('page anchors and local assets resolve, including CSS fonts and screenshots', t => {
  const { document } = createPage(t, { runScript: false });
  const stylesheets = [];

  function assertLocalFile(url) {
    const pathname = decodeURIComponent(url.pathname);
    const routeFiles = new Map([
      ['/', '/launch.html'],
      ['/download', '/download/index.html'],
      ['/download/', '/download/index.html'],
      ['/beta', '/beta/index.html'],
      ['/beta/', '/beta/index.html'],
      ['/testers/', '/testers/index.html'],
    ]);
    const file = new URL(
      `.${routeFiles.get(pathname) ?? pathname}`,
      publicRoot
    );
    assert.equal(
      statSync(file).isFile(),
      true,
      `Missing local asset: ${url.href}`
    );
  }

  for (const element of document.querySelectorAll(
    'a[href], img[src], script[src], link[href]'
  )) {
    const reference =
      element.getAttribute('href') ?? element.getAttribute('src');
    assert.ok(reference, `Empty reference on ${element.tagName}`);
    const url = new URL(reference, pageURL);
    if (url.origin !== new URL(pageURL).origin) continue;
    if (url.pathname === '/' && url.hash) {
      assert.ok(
        document.getElementById(decodeURIComponent(url.hash.slice(1))),
        `Missing anchor: ${reference}`
      );
    } else if (element.matches('a[download]')) {
      // Mobile releases are served separately from the checked-in site assets.
      assert.match(reference, /^\/updates\/mobile\/preview\/nota-.+\.apk$/);
    } else {
      assertLocalFile(url);
    }
    if (element.getAttribute('rel') === 'stylesheet') stylesheets.push(url);
  }

  for (const stylesheet of stylesheets) {
    const css = readFileSync(
      new URL(`.${stylesheet.pathname}`, publicRoot),
      'utf8'
    );
    for (const match of css.matchAll(/url\(\s*['"]?([^'"\s)]+)['"]?\s*\)/g)) {
      const url = new URL(match[1], stylesheet);
      if (url.origin === new URL(pageURL).origin) assertLocalFile(url);
    }
  }
});

void test('footer preserves the published privacy and terms links', t => {
  const { document } = createPage(t, { runScript: false });
  const footer = document.querySelector('footer');
  for (const [label, path] of [
    ['Privacy', '/privacy.html'],
    ['Terms', '/terms.html'],
  ]) {
    const link = footer.querySelector(`a[href="${path}"]`);
    assert.ok(link, `Missing ${label} link`);
    assert.equal(link.textContent.trim(), label);
    assert.equal(statSync(new URL(`.${path}`, publicRoot)).isFile(), true);
  }
});
