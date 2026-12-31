import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(
  new URL('../create-android-tester-form.gs', import.meta.url),
  'utf8'
);
const playLink = 'https://play.google.com/apps/testing/app.nota.pro';
const email = 'tester@example.com';
const confirmation = '15591568-0ef2-4dfb-8c06-345661da3667';

function signup() {
  const config = {
    testerGroup: 'testers@example.org',
    playOptInUrl: playLink,
    notaTesterFormId: 'test-form',
    emailItemId: '10',
  };
  const cache = new Map();
  const mail = [];
  const addresses = [];
  const members = new Set();
  const emailItem = {
    asTextItem: () => ({ createResponse: value => value }),
  };
  const form = {
    isAcceptingResponses: () => true,
    getItemById: id => (id === Number(config.emailItemId) ? emailItem : null),
    createResponse: () => ({
      withItemResponse: value => ({ submit: () => addresses.push(value) }),
    }),
    getResponses: () =>
      addresses.map(value => ({
        getResponseForItem: item => {
          assert.equal(item, emailItem);
          return { getResponse: () => value };
        },
      })),
  };
  const directory = {
    insert(member, group) {
      assert.equal(group, config.testerGroup);
      assert.equal(member.role, 'MEMBER');
      if (members.has(member.email)) throw new Error('Already a member');
      members.add(member.email);
    },
    hasMember: (group, address) => ({ isMember: members.has(address) }),
  };
  const post = runInNewContext(script + '\ndoPost', {
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }),
    },
    PropertiesService: {
      getScriptProperties: () => ({ getProperties: () => config }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: key => cache.get(key),
        put: (key, value) => cache.set(key, value),
        remove: key => cache.delete(key),
      }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'digest' },
      computeDigest: (algorithm, value) => value,
      base64EncodeWebSafe: value => value,
      getUuid: () => confirmation,
    },
    FormApp: { openById: () => form },
    AdminDirectory: { Members: directory },
    MailApp: {
      sendEmail: (to, subject, body) => mail.push({ to, body }),
    },
    HtmlService: {
      createHtmlOutput: html => ({
        setTitle: () => ({ addMetaTag: () => html }),
      }),
    },
  });
  return {
    config,
    form,
    directory,
    mail,
    addresses,
    members,
    submit: parameter => post({ parameter }),
  };
}

void test('only the inbox owner can enroll and see the Play link', () => {
  const { submit, mail, members, addresses } = signup();
  assert.match(submit({ email: ' Tester@Example.com ' }), /Check your inbox/);
  assert.match(submit({ email }), /Check your inbox/);
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to, email);
  assert.ok(mail[0].body.includes('/testers/#confirm=' + confirmation));
  assert.ok(!mail[0].body.includes(playLink));
  assert.equal(members.size, 0);
  assert.deepEqual(addresses, []);
  const result = submit({ confirmation, email: 'different@example.com' });
  assert.ok(result.includes(playLink));
  assert.deepEqual([...members], [email]);
  assert.deepEqual(addresses, [email]);
  assert.match(submit({ confirmation }), /expired/);
  submit({ email });
  assert.equal(mail.length, 2);
});

void test('email-list signup verifies requests before Play grants access', () => {
  const { config, submit, mail, addresses, members, directory } = signup();
  config.testerAccess = 'emailList';
  delete config.playOptInUrl;
  directory.insert = () => {
    throw new Error('Group unavailable');
  };
  assert.match(submit({ email }), /Check your inbox/);
  assert.ok(!mail[0].body.includes(playLink));
  assert.deepEqual(addresses, []);
  const result = submit({ confirmation });
  assert.match(result, /Email confirmed/);
  assert.match(result, /when your testing access is ready/);
  assert.ok(!result.includes(playLink));
  assert.deepEqual(addresses, [email]);
  assert.equal(members.size, 0);
  assert.match(submit({ confirmation }), /expired/);
  config.playOptInUrl = playLink;
  submit({ email });
  assert.ok(!submit({ confirmation }).includes(playLink));
  assert.deepEqual(addresses, [email]);
});

void test('a pending request cannot switch between Play lists and Groups', () => {
  for (const startWithList of [true, false]) {
    const { config, submit, members, addresses } = signup();
    if (startWithList) config.testerAccess = 'emailList';
    submit({ email });
    if (startWithList) delete config.testerAccess;
    else config.testerAccess = 'emailList';
    assert.match(submit({ confirmation }), /expired/);
    assert.deepEqual(addresses, []);
    assert.equal(members.size, 0);
  }
});

void test('paused, misconfigured and malformed requests send no mail', () => {
  const { submit, config, form, mail } = signup();
  submit({ email: 'two@example.com,more@example.com' });
  submit({ confirmation });
  config.playOptInUrl = playLink + '.beta';
  submit({ email });
  delete config.playOptInUrl;
  submit({ email });
  config.playOptInUrl = playLink;
  form.isAcceptingResponses = () => false;
  submit({ email });
  assert.equal(mail.length, 0);
});

void test('group errors withhold the link until membership is confirmed on retry', () => {
  const { directory, submit, members, addresses } = signup();
  submit({ email });
  directory.insert = () => {
    throw new Error('Directory unavailable');
  };
  assert.ok(!submit({ confirmation }).includes(playLink));
  members.add(email);
  assert.ok(submit({ confirmation }).includes(playLink));
  assert.deepEqual(addresses, [email]);
});
