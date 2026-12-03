// The fees page: the Activity view (Master Admin only): who changed what and when, newest first, kept for 90 days.
(function () {
  var FA = window.FeesApp = window.FeesApp || {};
  var overlay = document.getElementById('actOverlay');
  if (!overlay) { FA.openActivity = function () { }; return; }   // (the guest page has no Activity)
  var list = document.getElementById('actList');
  var sub = document.getElementById('actSub');
  var chips = document.getElementById('actChips');
  if (window.SwipeRow) SwipeRow.attach(chips);
  var GROUPS = { session: 'session', player: 'player', paid: 'paid', money: 'money', access: 'security', security: 'security' };
  var entries = [];
  var filter = 'all';
  var token = 0;

  // One formatter of each kind, made once: building an Intl formatter per row (toLocaleTimeString / toLocaleDateString) was most of the drawing time.
  var timeFmt = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });
  var dateFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

  function dayName(d, todayKey, yesterdayKey) {
    var key = d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate();
    if (key === todayKey) return 'Today';
    if (key === yesterdayKey) return 'Yesterday';
    return dateFmt.format(d);
  }

  function render() {
    list.textContent = '';
    list.scrollTop = 0;
    var shown = entries.filter(function (e) { return filter === 'all' || GROUPS[e.kind] === filter; });
    if (!shown.length) {
      var none = document.createElement('p');
      none.className = 'actnone';
      none.textContent = entries.length ? 'Nothing of this kind in the last 90 days.' : 'Nothing yet. Changes made on this page show up here.';
      list.appendChild(none);
      return;
    }
    var now = new Date();
    var todayKey = now.getFullYear() * 10000 + now.getMonth() * 100 + now.getDate();
    var y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    var yesterdayKey = y.getFullYear() * 10000 + y.getMonth() * 100 + y.getDate();
    var frag = document.createDocumentFragment();   // (the rows go in with one append, so the page lays out once)
    var last = '';
    shown.forEach(function (e) {
      var d = new Date(e.at);
      var day = dayName(d, todayKey, yesterdayKey);
      if (day !== last) {
        var h = document.createElement('h4');
        h.textContent = day;
        frag.appendChild(h);
        last = day;
      }
      var row = document.createElement('div');
      row.className = 'actrow' + (GROUPS[e.kind] ? ' k-' + GROUPS[e.kind] : '');   // (a plain 'session' class would pick up the home page's session box style)
      var time = document.createElement('span');
      time.className = 'actt';
      time.textContent = timeFmt.format(d);
      var body = document.createElement('div');
      body.className = 'actb';
      var text = document.createElement('span');
      text.textContent = e.text;
      body.appendChild(text);
      if (e.by) {
        var by = document.createElement('i');
        by.textContent = e.by;
        body.appendChild(by);
      }
      row.appendChild(time);
      row.appendChild(body);
      frag.appendChild(row);
    });
    list.appendChild(frag);
  }

  function paintChips() {
    Array.prototype.forEach.call(chips.querySelectorAll('button'), function (b) { b.classList.toggle('on', b.getAttribute('data-k') === filter); });
  }

  function open() {
    var mine = ++token;
    filter = 'all';
    paintChips();
    entries = [];
    list.textContent = '';
    sub.textContent = 'Loading...';
    overlay.style.display = 'flex';
    FeesCore.api('GET', '/activity', undefined, null)
      .then(function (data) {
        if (mine !== token) return;
        entries = (data && data.entries) || [];
        sub.textContent = 'Who changed what, newest first. Kept for ' + ((data && data.keepDays) || 90) + ' days.';
        render();
      })
      .catch(function (err) {
        if (mine !== token) return;
        sub.textContent = err.status === 403 ? 'Only the Master Admin can see this.' : 'Could not load the activity. ' + err.message;
      });
  }
  function close() { overlay.style.display = 'none'; token++; }

  FA.openActivity = open;
  chips.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-k]');
    if (!b) return;
    filter = b.getAttribute('data-k');
    paintChips();
    render();
  });
  document.getElementById('btnActClose').addEventListener('click', close);
  document.getElementById('btnActX').addEventListener('click', close);   // the same, pinned at the top right
  overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
  document.addEventListener('keydown', function (e) { if (Esc.mine(e, overlay)) close(); });
})();
