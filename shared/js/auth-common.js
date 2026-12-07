// What the login page (login.html) and the home page (index.html) share: the remembered sign-in, the call to api/auth (AuthController), the
// show-password eyes, the digits-only access-code boxes and the list of sports to sign up for. Load it before login.js / home.js.
// Tested without a browser by tests/http/auth-common.js.
(function () {
  var KEY = 'autobot.login';

  // Where a signed-in user goes: their own page, with their own code (the same as their personal link).
  function pageUrl(me) { return 'fees.html?u=' + encodeURIComponent(me.code); }

  // Only "Remember me" (localStorage) is read here: a sign-in kept just for this tab (sessionStorage) does not skip the form.
  function stored() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  function forget() {
    try { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); } catch (e) { }
  }
  function remember(me, keep) {
    forget();
    try { (keep ? localStorage : sessionStorage).setItem(KEY, JSON.stringify({ code: me.code, sport: me.sport, name: me.name })); } catch (e) { }
  }

  // Coming back with "Remember me" goes straight to the page; ?out=1 (from Log out) forgets the sign-in and shows the form instead.
  // True when the browser has been sent on to the page (the caller should then do nothing more).
  function goIfRemembered(search) {
    var query = new URLSearchParams(search || '');
    if (query.get('out')) { forget(); return false; }
    var me = stored();
    if (me && me.code && me.sport) {
      location.replace(pageUrl(me));
      return true;
    }
    return false;
  }

  function call(path, body) {
    return fetch('api/auth/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (data) {
        if (r.ok) return data;
        var err = new Error((data && (data.message || data.Message)) || 'Could not reach the server (' + r.status + ').');
        err.status = r.status;
        throw err;
      });
    });
  }

  function busy(button, on, label) {
    button.disabled = on;
    button.textContent = on ? 'Please wait...' : label;
  }

  // Every password box gets a small eye at its right end: press it to see what is typed, press again to hide it.
  var EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><g class="on"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></g>'
    + '<g class="off"><path d="M3 3l18 18M10.6 6.2A10 10 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.5 7.6C3.9 9.3 2 12 2 12s3.6 6 10 6a10 10 0 0 0 3.5-.6M9.9 9.9a3 3 0 0 0 4.2 4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g></svg>';
  function addEyes(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll('input[type="password"]'), function (input) {
      if (input.parentNode && input.parentNode.className === 'lg-pw') return;
      var wrap = document.createElement('div');
      wrap.className = 'lg-pw';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      var eye = document.createElement('button');
      eye.type = 'button';
      eye.className = 'lg-eye';
      eye.setAttribute('aria-label', 'Show password');
      eye.setAttribute('aria-pressed', 'false');
      eye.innerHTML = EYE;
      eye.addEventListener('click', function () {
        var showing = input.type === 'password';
        input.type = showing ? 'text' : 'password';
        eye.setAttribute('aria-pressed', showing ? 'true' : 'false');
        eye.setAttribute('aria-label', showing ? 'Hide password' : 'Show password');
      });
      wrap.appendChild(eye);
    });
  }

  // Access codes are 6 digits: only digits can be typed in these boxes (by id).
  function digitsOnly(ids) {
    ids.forEach(function (id) {
      var input = document.getElementById(id);
      if (!input) return;
      input.addEventListener('input', function () { input.value = input.value.replace(/\D/g, '').slice(0, 6); });
    });
  }

  // The sports to sign up for come from the database (api/auth/sports); the checkboxes already in the page are what shows until they
  // arrive (and stay if the list cannot be read).
  function loadSports(box) {
    if (!box) return;
    fetch('api/auth/sports').then(function (r) { return r.ok ? r.json() : null; }).then(function (data) {
      if (!data || !data.sports || !data.sports.length) return;
      var chosen = chosenSports(box.ownerDocument || document);
      box.textContent = '';
      box.style.gridTemplateColumns = 'repeat(' + Math.min(data.sports.length, 3) + ', 1fr)';
      data.sports.forEach(function (s) {
        var input = document.createElement('input');
        input.type = 'checkbox';   // one or more sports
        input.name = 'sport';
        input.id = 'sp_' + s.key;
        input.value = s.key;
        input.checked = chosen.indexOf(s.key) !== -1;
        var label = document.createElement('label');
        label.setAttribute('for', input.id);
        label.textContent = s.name;
        box.appendChild(input);
        box.appendChild(label);
      });
    }).catch(function () { });
  }

  function chosenSports(root) {
    return Array.prototype.map.call((root || document).querySelectorAll('input[name="sport"]:checked'), function (i) { return i.value; });
  }

  // The strip of logos above the card (login page and home page): up to 5 logos of registered hosts picked at random by the server
  // (api/auth/logos, only picture ids). They are repeated enough times to fill the width and slid by exactly one run, so the loop is
  // seamless. Nothing is shown if there are none (or the server cannot be reached). Returns a promise that never rejects.
  function loadLogos(strip, track) {
    if (!strip || !track) return Promise.resolve();
    return fetch('api/auth/logos')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        var ids = (data && data.logos) || [];
        if (!ids.length) { strip.hidden = true; return; }
        var step = 48 + 14;
        var copies = Math.max(2, Math.ceil(Math.max(strip.clientWidth, 320) / (step * ids.length)) + 1);
        for (var c = 0; c < copies; c++) {
          ids.forEach(function (id) {
            var img = new Image();
            img.alt = '';
            img.width = 48;
            img.height = 48;
            img.src = 'api/auth/logo-image?id=' + encodeURIComponent(id);
            track.appendChild(img);
          });
        }
        track.style.setProperty('--shift', '-' + (step * ids.length) + 'px');
        track.style.setProperty('--dur', Math.round(step * ids.length / 28) + 's');   // about 28 pixels a second
        strip.hidden = false;
        strip.classList.add('has-logos');
      })
      .catch(function () { strip.hidden = true; });
  }

  // A signed-in user goes to their page; "Remember me" (keep) decides whether the next visit skips the form.
  function finish(me, keep) {
    remember(me, keep);
    location.replace(pageUrl(me));
  }

  // Sign in with a typed username and password. An older account that has no access code yet is not let in: onNeedsPin(account) is called
  // so the page can ask for one (see setAccessCode); any other answer goes to the user's page. Rejects like call() when the login is refused.
  function signIn(o) {
    return call('login', { username: o.username, password: o.password }).then(function (account) {
      if (account.needsPin) { o.onNeedsPin(account); return; }
      finish(account, o.keep);
    });
  }

  // The older account's first access code (the password they just typed proves who they are), then on to their page.
  function setAccessCode(o) {
    return call('access-code', { username: o.username, password: o.password, pin: o.pin }).then(function () { finish(o.account, o.keep); });
  }

  window.RtpAuth = {
    KEY: KEY, pageUrl: pageUrl, stored: stored, forget: forget, remember: remember, goIfRemembered: goIfRemembered,
    call: call, busy: busy, addEyes: addEyes, digitsOnly: digitsOnly, loadSports: loadSports, chosenSports: chosenSports, loadLogos: loadLogos,
    finish: finish, signIn: signIn, setAccessCode: setAccessCode
  };
})();
