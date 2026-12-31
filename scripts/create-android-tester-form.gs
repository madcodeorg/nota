// Run in a dedicated Workspace Apps Script project with the Admin SDK
// Directory advanced service. Only the /exec deployment URL belongs on Nota.
const testersPage = 'https://thenota.app/testers/';
const playLink = 'https://play.google.com/apps/testing/app.nota.pro';

function createAndroidTesterForm() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const settings = PropertiesService.getScriptProperties();
    const id = settings.getProperty('notaTesterFormId');
    const form = id
      ? FormApp.openById(id)
      : FormApp.create('Nota Android testers', false);
    if (!id) {
      settings.setProperty('notaTesterFormId', form.getId());
    }

    if (!settings.getProperty('emailItemId')) {
      form
        .setDescription('Confirmed Android test requests from thenota.app')
        .setCollectEmail(false)
        .setLimitOneResponsePerUser(false)
        .setPublishingSummary(false);
      const item = form.getItems(FormApp.ItemType.TEXT)[0];
      const email = item ? item.asTextItem() : form.addTextItem();
      email.setTitle('Google Play email').setRequired(true);
      settings.setProperty('emailItemId', String(email.getId()));
    }
    console.log('Manage form: ' + form.getEditUrl());
    console.log('Accepting responses: ' + form.isAcceptingResponses());
    const group = settings.getProperty('testerGroup');
    if (group) {
      AdminDirectory.Members.list(group, { maxResults: 1, fields: 'kind' });
      console.log('Tester group is accessible.');
    }
  } finally {
    lock.releaseLock();
  }
}

function doPost(event) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return retry_();
  try {
    const config = PropertiesService.getScriptProperties().getProperties();
    // Bind each confirmation to the enrollment route the tester requested.
    const group =
      config.testerAccess === 'emailList' ? null : config.testerGroup;
    if (group !== null && (!group || config.playOptInUrl !== playLink)) {
      return retry_();
    }
    const form = FormApp.openById(config.notaTesterFormId);
    if (!form.isAcceptingResponses()) {
      return page_('Signups are closed for now.');
    }
    const cache = CacheService.getScriptCache();
    if (event.parameter.confirmation) {
      return confirm_(
        event.parameter.confirmation,
        cache,
        group,
        form,
        config.emailItemId
      );
    }
    return requestEmail_(event.parameter.email, cache, group);
  } catch {
    return retry_();
  } finally {
    lock.releaseLock();
  }
}

function requestEmail_(address, cache, group) {
  const email = (address || '').trim().toLowerCase();
  if (
    email.length > 254 ||
    !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)
  ) {
    return page_('Enter your Google Play email.');
  }
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    email
  );
  const cooldown = 'sent:' + Utilities.base64EncodeWebSafe(digest);
  if (!cache.get(cooldown)) {
    const code = Utilities.getUuid();
    const key = 'confirm:' + code;
    cache.put(key, JSON.stringify({ email, group, cooldown }), 900);
    try {
      MailApp.sendEmail(
        email,
        'Confirm your email for Nota on Android',
        'Confirm your request to test Nota on Android. This link expires in 15 minutes.\n\n' +
          testersPage +
          '#confirm=' +
          code +
          '\n\nIf you didn’t request this, you can ignore this email.'
      );
      cache.put(cooldown, code, 120);
    } catch (error) {
      cache.remove(key);
      throw error;
    }
  }
  return page_(
    'Check your inbox',
    'Open the link in your email to confirm your address.'
  );
}

function confirm_(code, cache, group, form, emailItemId) {
  if (!/^[\da-f-]{36}$/i.test(code)) return page_('Invalid confirmation link.');
  const key = 'confirm:' + code;
  const pending = JSON.parse(cache.get(key) || 'null');
  if (!pending || pending.group !== group) {
    return page_('This link has expired.', 'Request a new link from Nota.');
  }
  const { email } = pending;
  const item = form.getItemById(Number(emailItemId));
  const recorded = form
    .getResponses()
    .some(
      response => response.getResponseForItem(item)?.getResponse() === email
    );
  if (!recorded) {
    form
      .createResponse()
      .withItemResponse(item.asTextItem().createResponse(email))
      .submit();
  }
  if (group) {
    // A returning tester may already be a member.
    try {
      AdminDirectory.Members.insert({ email, role: 'MEMBER' }, group);
    } catch (error) {
      if (!AdminDirectory.Members.hasMember(group, email).isMember) throw error;
    }
  }
  cache.remove(key);
  if (cache.get(pending.cooldown) === code) cache.remove(pending.cooldown);
  if (!group) {
    return page_(
      'Email confirmed',
      'We’ll email you the Google Play link when your testing access is ready.'
    );
  }
  return page_(
    'You’re on the tester list',
    'Join the test on Google Play with the same account, then install Nota.',
    playLink,
    'Join on Google Play'
  );
}

function retry_() {
  return page_(
    'We couldn’t finish your request.',
    'Please try again in a moment.'
  );
}

// Use only fixed strings here. Never render an email or request parameter.
function page_(
  title,
  message = '',
  link = testersPage,
  label = 'Back to Nota'
) {
  return HtmlService.createHtmlOutput(
    `
    <main style="margin:10vh auto;max-width:28rem;padding:24px;font:17px/1.6 system-ui;color:#252821">
      <h1 style="font:normal 40px/1.1 Georgia,serif">${title}</h1>
      <p>${message}</p>
      <a target="_top" style="color:#4e5b3b" href="${link}">${label}</a>
    </main>`
  )
    .setTitle('Nota for Android')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
