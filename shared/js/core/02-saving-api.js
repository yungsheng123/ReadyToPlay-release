// FeesCore: the saving state, the call to the server (api) and drawing the player list.
// (Part of FeesCore (the player list, popups and the call to the server shared by every fee page): the files share the namespace window.FeesCoreParts; see fees.html for the order they load in.)
(function () {
  var FC = window.FeesCoreParts = window.FeesCoreParts || {};
  // What other files use from this one:
  FC.busyWhile = busyWhile;
  FC.api = api;
  FC.fetchTimed = fetchTimed;
  FC.WRITE_TIMEOUT_MS = 25000;   // a save that has had no answer after this long is given up (the host is told, and can look and try again)
  FC.READ_TIMEOUT_MS = 15000;
  FC.render = render;

  // ---- Saving state ----------------------------------------------------------------------------------
  // While anything is being saved, a see-through layer covers the page (with a "Saving..." note if it takes
  // more than a moment), so nothing can be tapped or typed until the server has answered.
  FC.busyCount = 0;
  FC.writeSeq = 0;         // goes up when a call that changes data starts and when it ends
  FC.writesInFlight = 0;   // calls that change data and have not been answered yet (also the quiet ones)
  var busyEl = document.createElement('div');
  busyEl.id = 'busy';
  busyEl.innerHTML = '<div class="pill" role="status"><span class="spin" aria-hidden="true"></span>Saving...</div>';
  document.body.appendChild(busyEl);

  function beginBusy() {
    FC.busyCount++;
    if (FC.busyCount !== 1) return;
    busyEl.classList.add('on');
    document.body.setAttribute('aria-busy', 'true');
    // Drop the cursor out of any box, so the phone keyboard goes away and typing can't carry on.
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function endBusy() {
    FC.busyCount = Math.max(0, FC.busyCount - 1);
    if (FC.busyCount !== 0) return;
    busyEl.classList.remove('on');
    document.body.removeAttribute('aria-busy');
  }

  // Keys do nothing while saving (Enter, Escape, ...).
  document.addEventListener('keydown', function (e) {
    if (FC.busyCount > 0) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  // Keeps the page locked until the promise has finished, whether it worked or not.
  function busyWhile(promise) {
    beginBusy();
    return promise.then(function (v) { endBusy(); return v; }, function (e) { endBusy(); throw e; });
  }
  // ---------------------------------------------------------------------------------------------------

  // A fetch that gives up: on a half-dead connection the browser may wait for minutes, and while a save waits the page is locked.
  // Rejects with an error marked timeout = true (and the same words every time).
  var TIMEOUT_TEXT = 'The server did not answer in time. Check your connection, then look at the list before you try again.';
  var NETWORK_TEXT = 'Could not reach the server. Check your connection and try again.';
  function fetchTimed(url, options, ms) {
    options = options || {};
    if (typeof AbortController === 'undefined') return fetch(url, options);
    var controller = new AbortController();
    var timedOut = false;
    var timer = setTimeout(function () { timedOut = true; controller.abort(); }, ms);
    options.signal = controller.signal;
    return fetch(url, options).then(function (r) { clearTimeout(timer); return r; }, function (e) {
      clearTimeout(timer);
      if (timedOut) { var t = new Error(TIMEOUT_TEXT); t.timeout = true; throw t; }
      throw e;
    });
  }

  // What the host reads when a call is refused: the server's own explanation when it gave one (e.g. which player already has a link),
  // else plain words for the usual cases, never "Server returned 429".
  function plainMessage(status, serverText) {
    if (status >= 500) return 'The server had a problem. Try again in a moment.';
    if (serverText) return serverText;
    if (status === 429) return 'Too many requests. Wait a moment, then try again.';
    if (status === 404) return 'That was not found. It may have been removed on another device.';
    if (status === 403) return 'You are not allowed to do that.';
    return 'The server did not accept that (' + status + ').';
  }

  // Calls api/<sport><path> with the link code (and the session, when there is one). Pass a scope as the
  // fourth argument to use another session than the current one, or null to send none. Anything that
  // changes data locks the page until it is saved; pass quiet = true for a background save that should not
  // (the calculators save like that while you type).
  function api(method, path, body, scopeOverride, quiet) {
    // The Sub Admin's page is look-only except for marking players paid and picking a session (the server checks this too).
    var adminMay = FC.admin && /\/(paid|mark-paid|select|show-latest)$/.test(path);
    if (FC.readOnly && method !== 'GET' && !adminMay) return Promise.reject(new Error('This page is view only'));
    var s = scopeOverride === undefined ? FC.scope : scopeOverride;
    if (method !== 'GET') FC.liveIdle = 0;   // the page is being used: the live look goes back to every 3 seconds
    // Every call that changes something is counted when it starts and when it ends (the quiet saves of the calculators too), so the live
    // reload can tell that a read of the page began before one of the host's own saves and must not be drawn over it (see 10-live.js).
    var isWrite = method !== 'GET';
    if (isWrite) { FC.writeSeq++; FC.writesInFlight++; }
    function writeDone() { if (isWrite) { FC.writeSeq++; FC.writesInFlight = Math.max(0, FC.writesInFlight - 1); } }
    var locks = method !== 'GET' && !quiet;   // this call keeps the page locked until it is done
    var held = false;
    function hold() { if (locks && !held) { held = true; beginBusy(); } }
    function release() { if (held) { held = false; endBusy(); } }
    hold();

    function send(afterNewCode) {
      var url = FC.ROOT + 'api/' + FC.cfg.sport + path + (path.indexOf('?') === -1 ? '?' : '&') + FC.authQuery() + (s ? '&s=' + encodeURIComponent(s) : '');   // (read again: a new code gives a new pass)
      return fetchTimed(url, {
        method: method,
        // X-Lean: this page can use the "only what changed" answers (a server that does not know it sends the whole page's data).
        headers: { 'Content-Type': 'application/json', 'X-Lean': '1', 'X-Tz-Offset': String(new Date().getTimezoneOffset()) },   // the time zone: the server's "today" and "now" are the host's own
        body: body === undefined ? undefined : JSON.stringify(body)
      }, method === 'GET' ? FC.READ_TIMEOUT_MS : FC.WRITE_TIMEOUT_MS).then(function (r) {
        FC.noteResponse(r);
        if (!r.ok) {
          if (r.status === 401 && FC.gated) {
            // The pass ran out. Do not reload (everything typed and not yet saved would be lost): ask for the code in place, then send this call once more.
            if (afterNewCode) FC.relock(true);   // still refused with the new code: start the page over, no endless loop
            else {
              release();   // the page must take keys while the code is typed
              return FC.reauth().then(function () { hold(); return send(true); });
            }
          }
          // The server sometimes explains itself (e.g. which player already has a link): keep that in err.body.
          return r.json().catch(function () { return null; }).then(function (data) {
            var e = new Error(plainMessage(r.status, data && (data.message || data.Message)));
            e.status = r.status;
            e.body = data;
            throw e;
          });
        }
        return r.status === 204 || r.headers.get('Content-Length') === '0' ? null : r.json().catch(function () { return null; });
      }, function (e) {
        if (e && (e.timeout || e.status)) throw e;
        var n = new Error(NETWORK_TEXT);   // fetch itself failed: the phone is offline or the server is down
        n.network = true;
        throw n;
      });
    }
    return send(false).then(function (v) { release(); writeDone(); return v; }, function (e) { release(); writeDone(); throw e; });
  }

  function render() {
    if (!FC.people.length) FC.editing = false;
    FC.grid.classList.toggle('editing', FC.editing);
    FC.grid.classList.toggle('avgrid', !!FC.cfg.tiles);   // players as an avatar grid, four to a row (also in select mode: the tiles stay as they are)
    var btnEdit = document.getElementById('btnEdit');   // the old Edit button is gone from the pages: a player is edited from their own popup
    if (btnEdit) { btnEdit.hidden = !FC.people.length || FC.readOnly; btnEdit.textContent = FC.editing ? 'Done' : 'Edit'; }
    FC.grid.textContent = '';
    var tiles = !!FC.cfg.tiles;
    if (!FC.people.length) FC.filter = 'all';
    // Tile pages can narrow the list to the unpaid, the paid, the female or the male players (not while selecting: the chips are the select shortcuts then).
    // (A tag filter whose tag nobody in the list has any more, or that a guest has, goes back to All.)
    if (FC.filter.indexOf('tag:') === 0 && !FC.tagChips().some(function (c) { return 'tag:' + c.key === FC.filter; })) FC.filter = 'all';
    var shown = (!tiles || FC.filter === 'all') ? FC.people : FC.people.filter(function (p) {
      if (FC.filter.indexOf('tag:') === 0) return FC.hasTagKey(p, FC.filter.slice(4));
      if (FC.filter === 'paid') return !!p.paid;
      if (FC.filter === 'unpaid') return !p.paid;
      return (p.gender === 'F' ? 'female' : 'male') === FC.filter;   // (a player saved before gender existed is male)
    });
    if (tiles && FC.sortMode !== 'default') {
      var order = {};
      FC.people.forEach(function (p, i) { order[p.id] = i; });
      shown = shown.slice().sort(function (a, b) {
        var c = String(a.name).toLowerCase().localeCompare(String(b.name).toLowerCase(), undefined, { sensitivity: 'base' });
        if (c === 0) return order[a.id] - order[b.id];   // the same name: the order they were added in
        return FC.sortMode === 'za' ? -c : c;
      });
    }
    shown.forEach(function (p, i) {
      var state = FC.viewOnly ? 'guestp' : (p.paid ? 'paid' : 'unpaid');   // a guest is not shown who has paid: every player looks the same
      var n = document.createElement('span');
      n.className = 'n';
      if (tiles) {
        // Tile: a round gender avatar, then the name (a status line and the tags are in the popup).
        var nameEl = document.createElement('span');
        nameEl.className = 'nm';
        nameEl.textContent = p.name;
        nameEl.title = p.name;   // (a long name is cut with "..." in the avatar grid; the title has all of it)
        n.appendChild(nameEl);
        if (!FC.viewOnly) {
          var st = document.createElement('small');
          st.className = 'st';
          st.textContent = p.paid ? '\u2713 Paid' + (p.paidBy ? ' \u00b7 ' + (p.paidBy === 'gm' ? 'GM' : 'Admin') : '') : 'Unpaid';
          n.appendChild(st);
        }
      } else {
        n.textContent = (i + 1) + '. ' + p.name;
      }
      var avatar = null;
      if (tiles) {
        avatar = document.createElement('span');
        avatar.className = 'av';
        avatar.setAttribute('aria-hidden', 'true');
        avatar.appendChild(FC.avatarFor(p.gender));
      }
      // A page can show a small second line under the name (pickleball: the player's unique link).
      var subText = FC.cfg.subtitle ? FC.cfg.subtitle(p) : '';
      if (subText) {
        var small = document.createElement('small');
        small.className = 'sub';
        small.textContent = subText;
        n.appendChild(small);
      }
      // A paid player shows who marked them (pickleball): "Marked by GM" (Master Admin) or "Marked by Admin" (Sub Admin).
      if (p.paid && p.paidBy && !tiles && !FC.viewOnly) {
        var by = document.createElement('small');
        by.className = 'by';
        by.textContent = 'Marked by ' + (p.paidBy === 'gm' ? 'GM' : 'Admin');
        n.appendChild(by);
      }

      // On a page that is only being looked at, the boxes are plain (not buttons).
      var tappable = !FC.readOnly || FC.admin;
      var b = document.createElement(tappable ? 'button' : 'div');
      var selecting = FC.editing && !!FC.cfg.bulkEdit;   // select mode: a tap ticks the player (a green ring and a tick on the avatar)
      var picked = selecting && !!FC.selected[p.id];
      b.className = 'p ' + state + (tiles ? ' tile avc' : '') + (picked ? ' picked' : '');   // avc: a cell of the avatar grid (a dragged copy keeps the class)
      if (tappable) {
        b.type = 'button';
        b.setAttribute('data-id', p.id);
        b.setAttribute('data-pid', p.id);
        if (selecting) b.setAttribute('aria-pressed', picked ? 'true' : 'false');
      }
      var s = document.createElement('span');
      s.className = 's';
      if (p.paid) s.innerHTML = FC.TICK;
      s.appendChild(document.createTextNode(p.paid ? 'Paid' : 'Unpaid'));
      if (avatar) b.appendChild(avatar);
      b.appendChild(n);
      if (!tiles && !FC.viewOnly) b.appendChild(s);
      FC.grid.appendChild(b);
    });
    var paidCount = FC.people.filter(function (p) { return p.paid; }).length;
    var pct = FC.people.length ? Math.round(paidCount * 100 / FC.people.length) : 0;
    document.getElementById('paidCount').textContent = paidCount;
    document.getElementById('total').textContent = FC.people.length;
    document.getElementById('barFill').style.width = pct + '%';
    document.getElementById('bar').setAttribute('aria-valuenow', pct);
    var emptyEl = document.getElementById('empty');
    emptyEl.textContent = FC.loading ? 'Loading...' : (FC.people.length && !shown.length ? (FC.filter === 'paid' ? 'Nobody has paid yet.' : FC.filter === 'female' ? 'No female players.' : FC.filter === 'male' ? 'No male players.' : 'Everybody has paid.') : (FC.emptyText || 'No players yet. Search above to add a player.'));
    // The page may show something richer than the plain message (cfg.emptyView(kind) gives an element, or null): kind is "loading",
    // "nosession" (no session yet), "noplayers" (a session with nobody in it) or "filter" (the filter shows nobody).
    if (!shown.length && FC.cfg.emptyView) {
      var kind = FC.loading ? 'loading' : FC.people.length ? 'filter' : FC.emptyText ? 'nosession' : 'noplayers';
      var view = FC.cfg.emptyView(kind);
      if (view) { emptyEl.textContent = ''; emptyEl.appendChild(view); }
    }
    emptyEl.hidden = shown.length > 0;
    document.getElementById('hint').hidden = FC.editing || FC.people.length < 2 || FC.readOnly || FC.filter !== 'all';
    document.getElementById('hint').textContent = FC.sortMode !== 'default' && tiles ? 'Sorted ' + FC.SORT_LABELS[FC.sortMode] + '. Choose Default to drag players into your own order.' : 'Hold a name, then drag to reorder';
    FC.renderChips(paidCount);
    if (FC.cfg.onCounts) FC.cfg.onCounts(paidCount, FC.people.length);
    FC.renderBulkBar();
    FC.noteListChanges();
  }
})();
