// The login page (login.html): the strip of logos, sign in, create an account, change a password. The remembered sign-in, the call to api/auth
// (AuthController), the show-password eyes, the digits-only code boxes and the list of sports are in auth-common.js (shared with the home page).
(function () {
  var A = window.RtpAuth;
  function el(id) { return document.getElementById(id); }

  // Coming back with "Remember me" goes straight to the page; ?out=1 (from Log out) shows the form instead.
  if (A.goIfRemembered(location.search)) return;

  // The strip of logos: up to 5 picked at random by the server. It is repeated enough times to fill the width and slid by
  // exactly one run, so the loop is seamless. Nothing is shown if there are none (or the server can't be reached).
  function loadLogos() {
    fetch('api/auth/logos')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        var ids = (data && data.logos) || [];
        if (!ids.length) return;
        var strip = el('logoStrip'), track = el('logoTrack');
        strip.hidden = false;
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
      })
      .catch(function () { });
  }
  loadLogos();

  A.addEyes(document);

  function show(id) {
    ['formSignIn', 'formSignUp', 'formChange'].forEach(function (f) { el(f).hidden = f !== id; });
    var signIn = id !== 'formSignUp';
    el('tabSignIn').className = signIn ? 'on' : '';
    el('tabSignUp').className = signIn ? '' : 'on';
    el('tabSignIn').setAttribute('aria-selected', signIn ? 'true' : 'false');
    el('tabSignUp').setAttribute('aria-selected', signIn ? 'false' : 'true');
    message('', false);
  }

  function message(text, good) {
    el('err').style.display = !good && text ? 'block' : 'none';
    el('err').textContent = good ? '' : text;
    el('ok').style.display = good && text ? 'block' : 'none';
    el('ok').textContent = good ? text : '';
  }

  // Every host chooses an access code; only digits can be typed in it.
  A.digitsOnly(['suPin', 'suPin2', 'pcPin', 'pcPin2']);

  el('tabSignIn').addEventListener('click', function () { show('formSignIn'); });
  el('tabSignUp').addEventListener('click', function () { show('formSignUp'); });
  el('goChange').addEventListener('click', function () { el('chUser').value = el('siUser').value; show('formChange'); });
  el('goBack').addEventListener('click', function () { show('formSignIn'); });
  // "Change password" on the home page's sign-in card comes here with #change.
  if (location.hash === '#change') { el('chUser').value = ''; show('formChange'); }

  var call = A.call, busy = A.busy;

  // An older pickleball account has no access code yet: the host chooses one now (the password they just typed proves who they are).
  function showPinSetup(me, user, pass, keep) {
    ['formSignIn', 'formSignUp', 'formChange'].forEach(function (f) { el(f).hidden = true; });
    document.querySelector('.lg-tabs').hidden = true;
    message('', false);
    el('formPin').hidden = false;
    el('pcPin').focus();
    el('formPin').onsubmit = function (e) {
      e.preventDefault();
      var pin = el('pcPin').value;
      if (!/^\d{6}$/.test(pin)) { message('The access code must be 6 digits.', false); return; }
      if (pin !== el('pcPin2').value) { message('The two codes are different.', false); return; }
      message('', false);
      busy(el('btnPin'), true, 'Save code and continue');
      A.setAccessCode({ account: me, username: user, password: pass, pin: pin, keep: keep })
        .catch(function (err) { message(err.message, false); busy(el('btnPin'), false, 'Save code and continue'); });
    };
  }

  el('formSignIn').addEventListener('submit', function (e) {
    e.preventDefault();
    var user = el('siUser').value.trim(), pass = el('siPass').value;
    if (!user || !pass) { message('Enter your username and password.', false); return; }
    message('', false);
    busy(el('btnSignIn'), true, 'Sign in');
    var keep = el('siRemember').checked;
    A.signIn({ username: user, password: pass, keep: keep, onNeedsPin: function (account) { showPinSetup(account, user, pass, keep); } })
      .catch(function (err) { message(err.message, false); busy(el('btnSignIn'), false, 'Sign in'); });
  });

  // The sports to sign up for come from the database; the two checkboxes in the page are what shows until they arrive.
  A.loadSports(document.querySelector('.lg-sport'));

  el('formSignUp').addEventListener('submit', function (e) {
    e.preventDefault();
    var sports = A.chosenSports(document);
    var sport = sports[0];
    var pass = el('suPass').value;
    if (!el('suName').value.trim()) { message('Enter your name.', false); return; }
    if (!el('suUser').value.trim()) { message('Choose a username.', false); return; }
    if (pass.length < 8) { message('Choose a password of at least 8 characters.', false); return; }
    if (pass !== el('suPass2').value) { message('The two passwords are different.', false); return; }
    if (!sport) { message('Choose at least one sport.', false); return; }
    var pin = el('suPin').value;
    if (!/^\d{6}$/.test(pin)) { message('Choose an access code of 6 digits.', false); return; }
    if (pin !== el('suPin2').value) { message('The two access codes are different.', false); return; }
    message('', false);
    busy(el('btnSignUp'), true, 'Create account');
    call('register', { name: el('suName').value.trim(), username: el('suUser').value.trim(), password: pass, sport: sport, sports: sports, pin: pin })
      .then(function (account) { A.finish(account, el('suRemember').checked); })
      .catch(function (err) { message(err.message, false); busy(el('btnSignUp'), false, 'Create account'); });
  });

  el('formChange').addEventListener('submit', function (e) {
    e.preventDefault();
    var user = el('chUser').value.trim(), old = el('chOld').value, next = el('chNew').value;
    if (!user || !old) { message('Enter your username and current password.', false); return; }
    if (next.length < 8) { message('Choose a new password of at least 8 characters.', false); return; }
    if (next !== el('chNew2').value) { message('The two new passwords are different.', false); return; }
    message('', false);
    busy(el('btnChange'), true, 'Change password');
    call('change-password', { username: user, password: old, newPassword: next })
      .then(function () {
        el('siUser').value = user;
        el('siPass').value = '';
        ['chOld', 'chNew', 'chNew2'].forEach(function (id) { el(id).value = ''; });
        show('formSignIn');
        message('Password changed. Sign in with the new one.', true);
      })
      .catch(function (err) { message(err.message, false); })
      .then(function () { busy(el('btnChange'), false, 'Change password'); });
  });
})();
