const { signupUrl } = document.querySelector('#main').dataset;
if (/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(signupUrl)) {
  const signup = document.querySelector('#signup');
  signup.action = signupUrl;
  // The email link carries a short-lived code in the fragment. Opening the
  // link alone (for example, in a mail scanner) never enrolls anyone.
  const code = new URLSearchParams(location.hash.slice(1)).get('confirm');
  if (code && /^[\da-f-]{36}$/i.test(code)) {
    document.querySelector('#request').hidden = true;
    document.querySelector('#email').disabled = true;
    const confirmation = signup.elements.namedItem('confirmation');
    confirmation.value = code;
    confirmation.disabled = false;
    document.querySelector('#confirm').hidden = false;
  }
  signup.hidden = false;
} else {
  document.querySelector('#closed').hidden = false;
}
