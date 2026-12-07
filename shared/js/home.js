// The home page (index.html): the card with its Create account / Sign in tabs, the buttons that scroll to it, the "Get started" bar on phones and
// the fade-in of the feature rows. The remembered sign-in, the calls to api/auth, the eyes, the digits-only boxes and the sports list are in
// auth-common.js (shared with the login page).
(function () {
  var A = window.RtpAuth;
  if (!A) return;   // auth-common.js did not load: the page is still readable, the card just has nothing to run
  function el(id) { return document.getElementById(id); }
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  A.addEyes(document);
  A.digitsOnly(['suPin', 'suPin2', 'pcPin', 'pcPin2']);
  A.loadSports(document.querySelector('#formStep2 .lg-sport'));
  A.loadLogos(el('logoStrip'), el('logoTrack'));   // the sliding logos of registered hosts above the card

  function message(text) {
    el('err').style.display = text ? 'block' : 'none';
    el('err').textContent = text || '';
  }

  // ---- One card, four forms: sign-up step 1 and 2, sign-in, and (older accounts) the first access code ------------------------------------
  var FORMS = ['formStep1', 'formStep2', 'formSignIn', 'formPin'];
  var signUpForm = 'formStep1';   // the sign-up form the visitor was on, so the Create account tab returns to it

  function showForm(id, focusId) {
    // Create account (step 1) and Sign in are made invisible instead of hidden, so they keep one shared height (see home.css, .hm-pair).
    FORMS.forEach(function (f) {
      if (f === 'formStep1' || f === 'formSignIn') { el(f).hidden = false; el(f).classList.toggle('hm-off', f !== id); }
      else el(f).hidden = f !== id;
    });
    el('formPair').className = id === 'formStep1' || id === 'formSignIn' ? 'hm-pair on' : 'hm-pair';   // see home.css: the two share one height
    var signIn = id === 'formSignIn';
    if (!signIn && id !== 'formPin') signUpForm = id;
    document.querySelector('#signup .lg-tabs').hidden = id === 'formPin';
    el('tabSignUp').className = signIn ? '' : 'on';
    el('tabSignIn').className = signIn ? 'on' : '';
    el('tabSignUp').setAttribute('aria-selected', signIn ? 'false' : 'true');
    el('tabSignIn').setAttribute('aria-selected', signIn ? 'true' : 'false');
    el('tabSignUp').tabIndex = signIn ? -1 : 0;   // one tab stop for the pair; the arrow keys move between them
    el('tabSignIn').tabIndex = signIn ? 0 : -1;
    message('');
    var target = focusId ? el(focusId) : el(id).querySelector('input');
    if (target) target.focus({ preventScroll: true });
    keepCardInView();
  }
  // Only the window is scrolled (never scrollIntoView: it can also scroll the clipped hero box inside itself and leave the page misaligned).
  function keepCardInView() {
    var r = el('signup').getBoundingClientRect();
    if (r.top < 0) window.scrollBy(0, r.top - 8);
    else if (r.bottom > window.innerHeight) window.scrollBy(0, Math.min(r.bottom - window.innerHeight + 8, r.top - 8));
  }
  function showStep(n, focusId) { showForm(n === 1 ? 'formStep1' : 'formStep2', focusId); }

  el('tabSignUp').addEventListener('click', function () { showForm(signUpForm); });
  el('tabSignIn').addEventListener('click', function () { showForm('formSignIn', 'siUser'); });
  // Tabs answer Left/Right (and Home/End): the other tab is shown and keeps the focus on itself, as tabs in other apps do.
  document.querySelector('#signup .lg-tabs').addEventListener('keydown', function (e) {
    var keys = { ArrowLeft: 'tabSignUp', ArrowRight: 'tabSignIn', Home: 'tabSignUp', End: 'tabSignIn' };
    if (!keys[e.key]) return;
    e.preventDefault();
    showForm(keys[e.key] === 'tabSignIn' ? 'formSignIn' : signUpForm, keys[e.key] === 'tabSignIn' ? 'siUser' : null);
    el(keys[e.key]).focus({ preventScroll: true });
  });

  // ---- Sign-up: step 1 only checks the fields; step 2 (sports, access code) makes the one register call, so there is never a half-made account --
  el('formStep1').addEventListener('submit', function (e) {
    e.preventDefault();
    // The same rules the server applies (AuthController.Register: it lower-cases the username), so a mistake is caught here, not after step 2.
    var user = el('suUser').value.trim().toLowerCase();
    if (!user) { message('Choose a username.'); el('suUser').focus(); return; }
    if (!/^[a-z0-9._-]{3,30}$/.test(user)) { message('Choose a username of 3 to 30 letters, digits, dots, dashes or underscores.'); el('suUser').focus(); return; }
    if (el('suPass').value.length < 8) { message('Choose a password of at least 8 characters.'); el('suPass').focus(); return; }
    if (el('suPass').value.toLowerCase() === user) { message("The password can't be the same as the username."); el('suPass').focus(); return; }
    showStep(2);
  });

  el('btnBack').addEventListener('click', function () { showStep(1); });

  var sending = false;
  el('formStep2').addEventListener('submit', function (e) {
    e.preventDefault();
    if (sending) return;
    if (!el('suName').value.trim()) { message('Enter your name.'); el('suName').focus(); return; }
    var sports = A.chosenSports(document);
    if (!sports.length) { message('Choose at least one sport.'); return; }
    var pin = el('suPin').value;
    if (!/^\d{6}$/.test(pin)) { message('Choose an access code of 6 digits.'); el('suPin').focus(); return; }
    if (pin !== el('suPin2').value) { message('The two access codes are different.'); el('suPin2').focus(); return; }
    message('');
    sending = true;
    A.busy(el('btnSignUp'), true, 'Create account');
    A.call('register', { name: el('suName').value.trim(), username: el('suUser').value.trim(), password: el('suPass').value, sport: sports[0], sports: sports, pin: pin })
      .then(function (account) { A.finish(account, el('suRemember').checked); })
      .catch(function (err) {
        sending = false;
        A.busy(el('btnSignUp'), false, 'Create account');
        // A problem with the username or password belongs to step 1: go back there with the message and the typed values (the name is on this step).
        if (/user ?name|password/i.test(err.message)) { showStep(1, /password/i.test(err.message) ? 'suPass' : 'suUser'); }
        else if (/\bname\b/i.test(err.message)) el('suName').focus();
        message(err.message);
      });
  });

  // ---- Sign-in (the same as the login page's) --------------------------------------------------------------------------------------------
  el('formSignIn').addEventListener('submit', function (e) {
    e.preventDefault();
    var user = el('siUser').value.trim(), pass = el('siPass').value, keep = el('siRemember').checked;
    if (!user || !pass) { message('Enter your username and password.'); return; }
    message('');
    A.busy(el('btnSignIn'), true, 'Sign in');
    A.signIn({ username: user, password: pass, keep: keep, onNeedsPin: function (account) { showAccessCode(account, user, pass, keep); } })
      .catch(function (err) { message(err.message); A.busy(el('btnSignIn'), false, 'Sign in'); });
  });

  // An older pickleball account has no access code yet: the host chooses one now.
  function showAccessCode(account, user, pass, keep) {
    showForm('formPin', 'pcPin');
    el('formPin').onsubmit = function (e) {
      e.preventDefault();
      var pin = el('pcPin').value;
      if (!/^\d{6}$/.test(pin)) { message('The access code must be 6 digits.'); return; }
      if (pin !== el('pcPin2').value) { message('The two codes are different.'); return; }
      message('');
      A.busy(el('btnPin'), true, 'Save code and continue');
      A.setAccessCode({ account: account, username: user, password: pass, pin: pin, keep: keep })
        .catch(function (err) { message(err.message); A.busy(el('btnPin'), false, 'Save code and continue'); });
    };
  }

  // ---- Getting to the card ------------------------------------------------------------------------------------------------------------------
  function scrollToTop() {
    // The very top of the page: the logo, the headline and the card are all in the first screen there.
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  }
  function openSignUp(e) {
    if (e) e.preventDefault();
    showForm(signUpForm);
    scrollToTop();
  }
  function openSignIn(e) {
    if (e) e.preventDefault();
    showForm('formSignIn', 'siUser');
    scrollToTop();
  }
  el('ctaBottom').addEventListener('click', openSignUp);
  el('getStarted').addEventListener('click', openSignUp);
  // The "Sign in" links keep their address (login.html) for a browser without script; with script they switch the card instead of leaving the page.
  el('goSignIn').addEventListener('click', openSignIn);
  el('footSignIn').addEventListener('click', openSignIn);
  if (location.hash === '#signin') openSignIn();
  window.addEventListener('hashchange', function () { if (location.hash === '#signin') openSignIn(); });

  // The "Get started" bar (phones) hides while the card is on screen.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      el('getStarted').classList.toggle('hm-gone', entries[0].isIntersecting);
    }, { threshold: 0.15 }).observe(el('signup'));
  } else el('getStarted').classList.add('hm-gone');   // an old browser cannot tell when the card is on screen: no bar, rather than a bar over the card

  // The feature rows fade in as they scroll into view (not for people who asked for less motion; without script they are simply there).
  var rows = document.querySelectorAll('.hm-row');
  if (rows.length && !reduceMotion && 'IntersectionObserver' in window) {
    document.documentElement.classList.add('hm-js');
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('hm-in');
        seen.unobserve(en.target);
      });
    }, { threshold: 0.12 });
    Array.prototype.forEach.call(rows, function (r) { seen.observe(r); });
  }
})();
