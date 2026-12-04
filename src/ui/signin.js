// The sign-in screen: a password form on the app's own page (no redirects;
// see the M1 findings). A hidden username field lets password managers
// (iCloud Keychain, 1Password) file and autofill it.

import { signIn } from '../storage/http.js';

export function createSignIn() {
  const el = document.createElement('div');
  el.className = 'signin';
  el.hidden = true;
  el.innerHTML = `
    <form class="signin-card" autocomplete="on">
      <h1>Journal</h1>
      <p class="signin-why"></p>
      <input type="text" name="username" autocomplete="username" value="journal" hidden />
      <input name="password" type="password" autocomplete="current-password" placeholder="Password" required />
      <button type="submit">Sign in</button>
      <p class="signin-error" role="alert"></p>
    </form>`;
  document.body.append(el);
  const form = el.querySelector('form');
  const password = form.elements.password;
  const error = el.querySelector('.signin-error');
  const why = el.querySelector('.signin-why');

  let waiting = [];
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.textContent = '';
    form.querySelector('button').disabled = true;
    try {
      await signIn(password.value);
      password.value = '';
      el.hidden = true;
      document.body.classList.remove('signed-out');
      const w = waiting;
      waiting = [];
      w.forEach((resolve) => resolve());
    } catch (err) {
      error.textContent = err.message;
      password.select();
    } finally {
      form.querySelector('button').disabled = false;
    }
  });

  return {
    get visible() { return !el.hidden; },
    /** Show the form; resolves once signed in. */
    show(reason = '') {
      why.textContent = reason;
      el.hidden = false;
      document.body.classList.add('signed-out');
      password.focus();
      return new Promise((resolve) => waiting.push(resolve));
    },
  };
}
