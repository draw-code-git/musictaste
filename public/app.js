/* Tastebuds — front end */

(function () {
  'use strict';

  // ----------------------------------------------------------- cover field
  // Positions are hand-placed to keep the centre column clear so the
  // headline and search bar always sit on clean background.

  var SLOTS = [
    // left wing
    { x: 5.5, y: 19, s: 88, r: -8 },
    { x: 14,  y: 33, s: 62, r: 6 },
    { x: 2.5, y: 47, s: 96, r: -4 },
    { x: 17,  y: 55, s: 70, r: 10 },
    { x: 7.5, y: 69, s: 58, r: -12 },
    { x: 20,  y: 11, s: 54, r: 4 },
    { x: 1.5, y: 79, s: 76, r: 7 },
    { x: 25,  y: 77, s: 50, r: -6 },
    // right wing
    { x: 78,  y: 15, s: 74, r: 7 },
    { x: 88,  y: 26, s: 92, r: -5 },
    { x: 75,  y: 40, s: 56, r: 9 },
    { x: 91.5,y: 49, s: 68, r: -9 },
    { x: 80,  y: 61, s: 84, r: 5 },
    { x: 90,  y: 73, s: 54, r: -7 },
    { x: 71.5,y: 81, s: 64, r: 11 },
    { x: 95,  y: 9,  s: 50, r: -3 },
    // top band
    { x: 34,  y: 7,  s: 66, r: -7 },
    { x: 63,  y: 5,  s: 58, r: 8 },
    { x: 48,  y: 2,  s: 46, r: 4 },
    // bottom band
    { x: 37,  y: 83, s: 72, r: 6 },
    { x: 57,  y: 87, s: 60, r: -8 },
    { x: 48,  y: 77, s: 46, r: 9 },
    { x: 66,  y: 92, s: 52, r: -4 }
  ];

  // On a phone the content fills the width, so the side columns have nowhere to
  // live. Frame the hero top and bottom instead of flanking it.
  var SLOTS_SM = [
    { x: 7,  y: 4,  s: 58, r: -8 },
    { x: 68, y: 2,  s: 50, r: 6 },
    { x: 40, y: 8,  s: 42, r: 10 },
    { x: 5,  y: 80, s: 62, r: 7 },
    { x: 62, y: 84, s: 54, r: -6 },
    { x: 33, y: 90, s: 46, r: 9 },
    { x: 87, y: 12, s: 44, r: -10 }
  ];

  var field = document.getElementById('field');
  var items = [];          // one entry per rendered cover

  function shuffle(a, seed) {
    var s = seed || 1, out = a.slice();
    for (var i = out.length - 1; i > 0; i--) {
      s = (s * 1664525 + 1013904223) >>> 0;
      var j = s % (i + 1);
      var t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  }

  function paintField(covers) {
    if (!field || !covers.length) return;
    var picks = shuffle(covers, Date.now() % 100000);
    var frag = document.createDocumentFragment();
    var slots = window.matchMedia('(max-width: 820px)').matches ? SLOTS_SM : SLOTS;

    // Never show the same cover twice: if there are fewer covers than slots,
    // drop slots at random rather than repeating artwork.
    if (picks.length < slots.length) {
      slots = shuffle(slots, 7).slice(0, picks.length);
    }

    slots.forEach(function (slot, i) {
      // Outer element positions and reacts to the pointer.
      var el = document.createElement('div');
      el.className = 'cover';
      el.style.left = slot.x + '%';
      el.style.top = slot.y + '%';
      el.style.width = slot.s + 'px';
      el.style.height = slot.s + 'px';

      // Inner element carries the idle drift, so the two transforms don't fight.
      var inner = document.createElement('div');
      inner.className = 'cover-inner';
      inner.style.setProperty('--rot', slot.r + 'deg');
      inner.style.setProperty('--rot2', (slot.r + (slot.r > 0 ? -3 : 3)) + 'deg');
      inner.style.setProperty('--dur', (11 + (i % 7) * 1.7).toFixed(1) + 's');
      inner.style.setProperty('--delay', (-(i % 9) * 1.3).toFixed(1) + 's');

      var img = new Image();
      img.src = 'covers/' + picks[i % picks.length];
      img.alt = '';
      img.loading = i < 8 ? 'eager' : 'lazy';
      img.decoding = 'async';
      img.draggable = false;

      inner.appendChild(img);
      el.appendChild(inner);
      frag.appendChild(el);

      items.push({ el: el, cx: 0, cy: 0, x: 0, y: 0, tx: 0, ty: 0, k: 1, tk: 1 });
    });

    field.appendChild(frag);
    paintBadge(picks);

    requestAnimationFrame(function () {
      declutter();
      measure();
      startPointer();
    });
    window.addEventListener('resize', debounce(function () {
      declutter(); measure();
    }, 150));
    // Fired when something appears in the hero after load (a returning
    // visitor's match card), so the covers move out of its way.
    window.addEventListener('tastebuds:layout', function () {
      requestAnimationFrame(function () { declutter(); measure(); });
    });
    window.addEventListener('scroll', function () { dirty = true; }, { passive: true });

    // The headline changes width when the webfont swaps in, so re-check then.
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        setTimeout(function () { declutter(); measure(); }, 30);
      });
    }
  }

  function paintBadge(picks) {
    var stack = document.getElementById('badgeStack');
    if (!stack) return;
    for (var i = 0; i < 4; i++) {
      var s = document.createElement('span');
      s.style.backgroundImage = 'url(covers/' + picks[(i * 5) % picks.length] + ')';
      stack.appendChild(s);
    }
  }

  // ?v= is deliberate. An earlier header marked the manifest immutable, so
  // every browser that loaded the site before that was fixed is holding the
  // old twenty-cover list and will not even ask for a new one. A different URL
  // is the only way past a cache entry like that. Bump it when covers change.
  fetch('covers/manifest.json?v=22')
    .then(function (r) { return r.json(); })
    .then(function (d) { paintField(d.covers || []); })
    .catch(function () { /* no covers — the sky still looks fine */ });

  // ------------------------------------------------- pointer interaction
  // Covers drift away from the cursor and lift slightly as it approaches,
  // then settle back. Positions are eased each frame rather than transitioned
  // so fast mouse movement still feels attached rather than laggy.

  var RADIUS = 240;      // px of influence
  var PUSH = 60;         // px of travel at the very centre
  var LIFT = 0.18;       // extra scale at the very centre
  var EASE = 0.13;       // lerp factor per frame

  var pointer = { x: -99999, y: -99999, on: false };
  var dirty = true;
  var running = false;

  function measure() {
    var f = field.getBoundingClientRect();
    items.forEach(function (it) {
      // offset* ignores transforms, so these stay stable while covers move.
      it.cx = f.left + it.el.offsetLeft + it.el.offsetWidth / 2;
      it.cy = f.top + it.el.offsetTop + it.el.offsetHeight / 2;
    });
    dirty = false;
  }

  function startPointer() {
    // No media-query gate on purpose. A hybrid touch laptop reports
    // `pointer: coarse` and would lose the effect for no reason; a phone with
    // no mouse simply never fires mousemove, so this self-gates correctly.
    // Reduced motion is a real preference, so that one we do honour.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    window.addEventListener('mousemove', function (e) {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.on = true;
      kick();
    }, { passive: true });

    document.addEventListener('mouseleave', function () {
      pointer.on = false;
      kick();
    });

    kick();
  }

  function kick() {
    if (running) return;
    running = true;
    requestAnimationFrame(tick);
  }

  function tick() {
    if (dirty) measure();

    var moving = false;

    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      it.tx = 0; it.ty = 0; it.tk = 1;

      if (pointer.on) {
        var dx = it.cx - pointer.x;
        var dy = it.cy - pointer.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < RADIUS && dist > 0.01) {
          var t = 1 - dist / RADIUS;
          var force = Math.pow(t, 1.5);      // soft falloff, strongest up close
          it.tx = (dx / dist) * force * PUSH;
          it.ty = (dy / dist) * force * PUSH;
          it.tk = 1 + force * LIFT;
        }
      }

      it.x += (it.tx - it.x) * EASE;
      it.y += (it.ty - it.y) * EASE;
      it.k += (it.tk - it.k) * EASE;

      if (Math.abs(it.tx - it.x) > 0.1 || Math.abs(it.ty - it.y) > 0.1 ||
          Math.abs(it.tk - it.k) > 0.001) moving = true;

      if (Math.abs(it.x) < 0.1 && Math.abs(it.y) < 0.1 && Math.abs(it.k - 1) < 0.001) {
        it.el.style.transform = '';
        it.el.style.zIndex = '';
        if (it.near) { it.el.classList.remove('near'); it.near = false; }
      } else {
        it.el.style.transform =
          'translate3d(' + it.x.toFixed(2) + 'px,' + it.y.toFixed(2) + 'px,0) scale(' + it.k.toFixed(3) + ')';
        var near = it.k > 1.02;
        it.el.style.zIndex = near ? '2' : '';
        if (near !== it.near) { it.el.classList.toggle('near', near); it.near = near; }
      }
    }

    if (moving || pointer.on) {
      requestAnimationFrame(tick);
    } else {
      running = false;
    }
  }

  // ------------------------------------------------------------ declutter
  // Keep the cover field clear of the text. Any cover whose box overlaps the
  // hero content gets pushed outward; if there's nowhere to push it, it hides.
  // Hand-placed coordinates can't survive every viewport — this can.

  function declutter() {
    var hero = document.querySelector('.hero');
    if (!hero || !field) return;

    var f = field.getBoundingClientRect();
    // Vertical padding is larger because the idle drift animation moves each
    // cover up to 18px after this measurement is taken — offsetTop doesn't see
    // transforms, so the clearance has to be built in.
    var PAD_X = 38;
    var PAD_Y = 44;
    var obstacles = [];

    function pushRect(r) {
      if (!r || !r.width || !r.height) return;
      obstacles.push({
        l: r.left - f.left - PAD_X,
        r: r.right - f.left + PAD_X,
        t: r.top - f.top - PAD_Y,
        b: r.bottom - f.top + PAD_Y
      });
    }

    // Centred text is far narrower than its container, so measure the actual
    // rendered line boxes with a Range rather than the element.
    ['.headline', '.helper', '.secondary'].forEach(function (sel) {
      var el = hero.querySelector(sel);
      if (!el) return;
      try {
        var range = document.createRange();
        range.selectNodeContents(el);
        Array.prototype.forEach.call(range.getClientRects(), pushRect);
      } catch (e) {
        pushRect(el.getBoundingClientRect());
      }
    });

    // These are genuinely box-shaped, so their own rects are right.
    ['.badge', '.searchbar', '.mine'].forEach(function (sel) {
      var el = hero.querySelector(sel);
      if (el && !el.hidden) pushRect(el.getBoundingClientRect());
    });
    Array.prototype.forEach.call(hero.querySelectorAll('.pills li'), function (li) {
      pushRect(li.getBoundingClientRect());
    });
    var logo = document.querySelector('.topbar .logo');
    if (logo) pushRect(logo.getBoundingClientRect());

    var mid = f.width / 2;

    items.forEach(function (it) {
      var el = it.el;
      el.style.visibility = '';
      el.style.marginLeft = '';

      // offset* is layout-only, so the pointer transform doesn't skew this.
      var c = {
        l: el.offsetLeft,
        r: el.offsetLeft + el.offsetWidth,
        t: el.offsetTop,
        b: el.offsetTop + el.offsetHeight
      };

      var shift = 0;
      for (var i = 0; i < obstacles.length; i++) {
        var o = obstacles[i];
        var l = c.l + shift, r = c.r + shift;
        if (l < o.r && r > o.l && c.t < o.b && c.b > o.t) {
          // Push away from the centre of the page, never across it.
          shift += (c.l + c.r) / 2 < mid ? o.l - r : o.r - l;
        }
      }
      if (!shift) return;

      var newL = c.l + shift;
      var w = el.offsetWidth;
      if (newL < -w * 0.5 || newL > f.width - w * 0.5) {
        el.style.visibility = 'hidden';   // nowhere clear to put it
      } else {
        el.style.marginLeft = shift.toFixed(0) + 'px';
      }
    });

    dirty = true;
  }

  function debounce(fn, ms) {
    var t;
    return function () { clearTimeout(t); t = setTimeout(fn, ms); };
  }

  // ------------------------------------------------------------ live count

  // DEMO is for the static preview only (no API deployed at all), where the
  // form can show its success state without saving.
  //
  // It must NEVER switch on because the backend is broken. A 500 means the API
  // is there and failing — usually no database attached — and faking success
  // then would quietly swallow real submissions. Only a 404 counts.
  var DEMO = false;
  var countEl = document.getElementById('liveCount');

  function refreshCount() {
    fetch('api/stats')
      .then(function (r) {
        if (r.status === 404) {
          DEMO = true;                       // no API deployed: static preview
          throw new Error('no api');
        }
        if (!r.ok) throw new Error('api error ' + r.status);
        return r.json();
      })
      .then(function (d) {
        if (countEl && typeof d.count === 'number') countEl.textContent = d.count;
      })
      .catch(function (err) {
        if (countEl) countEl.textContent = '0';
        var b = document.getElementById('badge');
        if (!b) return;
        b.title = DEMO
          ? 'Preview mode — no backend connected'
          : 'Backend is up but erroring (' + err.message + ') — check the database';
        if (!DEMO) console.error('[tastebuds] /api/stats failed:', err.message,
          '— is a database attached? Submissions will NOT save.');
      });
  }
  refreshCount();

  // ------------------------------------------------------- step 1 → step 2

  var wrappedUrl = '';
  var artistList = [];
  var songList = [];
  var sourceTag = 'spotify';
  var cardGenre = '';      // read off a card photo; a link brings its own
  var cardMinutes = null;
  var step1 = document.getElementById('step1');
  var sheet = document.getElementById('sheet');
  var sheetX = document.getElementById('sheetX');
  var errEl = document.getElementById('err');

  function parseArtists(v) {
    return String(v || '')
      .split(/[,\n]/)
      .map(function (s) { return s.replace(/\s+/g, ' ').trim(); })
      .filter(Boolean)
      .slice(0, 8);
  }

  // One field, two accepted inputs. Mirrors the server so bad input fails
  // instantly rather than after they've filled in the whole second step.
  //
  // The Wrapped share link (spotify.com/wrapped-share/<hex>) is unique per
  // person. Spotify's "Your Top Songs" playlist link is NOT — it's the same
  // 37i9dQZEVXc… URL for everyone, resolved per-account at view time, so it
  // says nothing about whose taste it is. Rejected on sight.
  function parseInput(v) {
    var s = String(v || '').trim();
    if (!s) return { error: 'empty' };

    var share = s.match(/wrapped-share\/([0-9a-f]{24,40})/i);
    if (share) {
      return { url: 'https://www.spotify.com/wrapped-share/' + share[1].toLowerCase() };
    }
    if (/37i9dQZEVXc/i.test(s)) return { error: 'alias' };
    if (/spotify[.:]/i.test(s)) return { error: 'badlink' };

    var list = parseArtists(s);
    if (list.length < 3) return { error: 'few' };
    return { artists: list };
  }

  var MSG = {
    alias: 'That\u2019s Spotify\u2019s playlist link \u2014 it opens something different for everyone, so it can\u2019t tell us your taste. Share your Wrapped story instead, or type your top artists.',
    badlink: 'That’s not a Wrapped link. Open Wrapped → last slide → Share → Copy link, or just type your top artists.',
    few: 'Give us at least 3 artists, separated by commas.',
    empty: 'Paste your Wrapped link, or type your top artists.'
  };

  step1.addEventListener('submit', function (e) {
    e.preventDefault();
    var input = document.getElementById('taste');
    var parsed = parseInput(input.value);

    if (parsed.error) {
      input.focus();
      input.style.boxShadow = '0 0 0 3px rgba(232,80,58,.25)';
      setTimeout(function () { input.style.boxShadow = ''; }, 1200);
      document.querySelector('.helper').textContent = MSG[parsed.error];
      return;
    }

    wrappedUrl = parsed.url || '';
    artistList = parsed.artists || [];
    songList = [];
    sourceTag = 'spotify';
    cardGenre = '';
    cardMinutes = null;
    document.getElementById('sheetSub').textContent = artistList.length
      ? 'Got your ' + artistList.length + ' artists. Where do we send your match?'
      : 'Got your Wrapped. Where do we send your match?';
    openSheet();
  });

  // The photo path collects the same name, handle and consent, so it hands
  // its artists over and reuses this sheet rather than growing a second one.
  window.openSheetWith = function (data) {
    wrappedUrl = '';
    artistList = (data && data.artists) || [];
    songList = (data && data.songs) || [];
    sourceTag = (data && data.source) || 'spotify';
    cardGenre = (data && data.genre) || '';
    cardMinutes = (data && data.minutes) || null;
    document.getElementById('sheetSub').textContent =
      'Got your ' + artistList.length + ' artists. Where do we send your match?';
    openSheet();
  };

  function openSheet() {
    sheet.hidden = false;
    document.body.style.overflow = 'hidden';
    var first = sheet.querySelector('input[name="name"]');
    if (first) setTimeout(function () { first.focus(); }, 60);
  }
  function closeSheet() {
    sheet.hidden = true;
    document.body.style.overflow = '';
  }
  sheetX.addEventListener('click', closeSheet);
  sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !sheet.hidden) closeSheet();
  });

  // ---------------------------------------------------------------- submit

  var step2 = document.getElementById('step2');
  var btn = document.getElementById('submitBtn');

  step2.addEventListener('submit', function (e) {
    e.preventDefault();
    errEl.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Putting you in…';

    var fd = new FormData(step2);
    var payload = {
      name: fd.get('name'),
      twitter: fd.get('twitter'),
      platform: fd.get('platform') || 'x',
      spotify_url: fd.get('spotify_url') || '',
      wrapped_url: wrappedUrl,
      artists: artistList,
      songs: songList,
      source: sourceTag,
      genre: cardGenre,
      minutes: cardMinutes,
      consent: !!fd.get('consent')
    };

    if (DEMO) {
      setTimeout(function () {
        closeSheet();
        showDone(null);
        btn.disabled = false;
        btn.textContent = 'Put me in the pool';
      }, 450);
      return;
    }

    fetch('api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      // A crashed function returns Vercel's HTML error page, not JSON. Parsing
      // that blind produces "Unexpected token 'A'", which tells the user nothing.
      .then(function (r) {
        return r.text().then(function (body) {
          var d;
          try {
            d = JSON.parse(body);
          } catch (e) {
            d = {
              error: r.status >= 500
                ? 'The server is down right now — this is on us, not you. Try again in a minute.'
                : 'Something went wrong (' + r.status + '). Try again?'
            };
            console.error('[tastebuds] non-JSON response from api/submit:',
              r.status, body.slice(0, 200));
          }
          return { ok: r.ok, d: d };
        });
      })
      .then(function (res) {
        if (!res.ok) throw new Error(res.d.error || 'Something went wrong.');
        remember(payload.twitter, payload.platform);
        closeSheet();
        showDone(res.d.count, res.d);
        refreshCount();
        loadMine();
      })
      .catch(function (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      })
      .finally(function () {
        btn.disabled = false;
        btn.textContent = 'Put me in the pool';
      });
  });

  // Straight back to the first step, with the box empty and ready.
  (function () {
    var b = document.getElementById('doneAgainBtn');
    if (!b) return;
    b.addEventListener('click', function () {
      var done = document.getElementById('done');
      if (done) { done.hidden = true; document.body.style.overflow = ''; }
      var input = document.querySelector('.searchbar input');
      if (input) { input.value = ''; input.focus(); input.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    });
  })();

  function showDone(count, info) {
    var done = document.getElementById('done');
    var pos = document.getElementById('donePos');
    var share = document.getElementById('shareBtn');

    if (typeof count === 'number') {
      pos.textContent = 'You’re #' + count + ' in the pool.';
    }

    // Show the match here, in front of them. It used to render on the page
    // behind this card, so people saw a position number, a share prompt, and
    // concluded they had not been matched at all.
    var mineSlot = document.getElementById('doneMine');
    if (mineSlot && typeof window.fetchMine === 'function') {
      mineSlot.hidden = true;
      var tries = 0;
      var look = function () {
        window.fetchMine().then(function (d) {
          if (d && d.match && typeof window.renderMineInto === 'function') {
            window.renderMineInto(mineSlot, d);
            var h2 = done.querySelector('h2');
            if (h2) h2.textContent = 'You\u2019re in. Here they are.';
          } else if (d && (d.pending || (!d.match && !d.searching)) && tries < 4) {
            // Their link is still being read; it usually lands within seconds.
            tries++;
            setTimeout(look, 1200);
          } else if (d && d.searching && typeof window.renderMineInto === 'function') {
            window.renderMineInto(mineSlot, d);
          }
        }).catch(function () { /* the page behind still has it */ });
      };
      look();
    }

    // The server already tried to read their link. If it couldn't, say so now,
    // while they still have Spotify open — not silently, which leaves them
    // believing they're in when they can never be matched.
    var warn = document.getElementById('doneWarn');
    if (warn) {
      if (info && info.needsBetterLink) {
        warn.innerHTML =
          '<strong>We couldn\u2019t read that link.</strong> It opens a Wrapped card, but not ' +
          'the one with your artists on it. Open Wrapped, swipe to ' +
          '<a href="which-slide.html" target="_blank" rel="noopener">\u201cYour Year in Music\u201d</a> ' +
          '\u2014 the card with top artists, top songs, minutes and genre all on it \u2014 then Share, ' +
          'Copy link, and paste it again here. Takes ten seconds and you\u2019ll be matched properly.';
        warn.hidden = false;
        var again = document.getElementById('doneAgain');
        if (again) again.hidden = false;
      } else {
        warn.hidden = true;
        var a2 = document.getElementById('doneAgain');
        if (a2) a2.hidden = true;
      }
    }
    var text = 'just dropped my Wrapped into tastebuds — it finds the stranger with your exact taste and introduces you. ' + location.origin;
    share.href = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(text);

    var wa = document.getElementById('shareWa');
    if (wa) wa.href = 'https://wa.me/?text=' + encodeURIComponent(text);

    done.hidden = false;
    document.body.style.overflow = 'hidden';
    done.addEventListener('click', function (e) {
      if (e.target === done) { done.hidden = true; document.body.style.overflow = ''; }
    });
  }
})();

(function () {
  // The handle field follows the platform toggle, so the example looks right.
  var handleInput = document.getElementById('handleInput');
  if (!handleInput) return;
  var PLACEHOLDER = { x: '@yourhandle', instagram: 'yourusername' };
  document.querySelectorAll('input[name="platform"]').forEach(function (r) {
    r.addEventListener('change', function () {
      handleInput.placeholder = PLACEHOLDER[r.value] || PLACEHOLDER.x;
    });
  });
})();


// ---------------------------------------------------------- your match
// Someone who has already filled this in should land on their own match, not
// on the form again. It is rescored on every visit against whoever is in the
// pool at that moment, so it changes as people arrive.

(function () {
  var KEY = 'tastebuds.me';

  window.remember = function (handle, platform) {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        handle: String(handle || '').trim().replace(/^@+/, '').toLowerCase(),
        platform: platform === 'instagram' ? 'instagram' : 'x'
      }));
    } catch (e) { /* private window, nothing to do */ }
  };

  function recall() {
    try {
      var raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  var panel = document.getElementById('mine');
  if (!panel) return;

  // "Only 6 people here listed Karan Aujla. You're two of them." Escaped for
  // the page, plain for the share image.
  function rareLine(m, html) {
    var name = html ? esc(m.hook) : m.hook;
    var n = m.hookCount;
    if (n && n <= 2) return 'Only you two listed ' + name + ' here' + (html ? '.' : '');
    if (n) return html
      ? 'Only ' + n + ' people here listed ' + name + '. You\u2019re two of them.'
      : 'Only ' + n + ' people here listed ' + name;
    return 'Only a few people here listed ' + name + (html ? '.' : '');
  }

  function esc(t) {
    return String(t == null ? '' : t)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function render(d) {
    renderInto(panel, d);
    relayout();
  }

  // Someone who has already dropped their taste comes back for their match,
  // not for the form. So for them the card moves to the top of the page and
  // the form sits underneath it, instead of the card waiting below the fold.
  var hero = document.querySelector('.hero');
  function relayout() {
    try { window.dispatchEvent(new Event('tastebuds:layout')); } catch (e) { /* old browser */ }
  }
  function putMatchFirst() {
    if (!hero || panel.parentNode === hero) return;
    hero.insertBefore(panel, hero.firstElementChild);
    panel.classList.add('mine-top');
  }
  function showFinding() {
    panel.innerHTML =
      '<p class="mine-eyebrow">YOUR CLOSEST TASTE, RIGHT NOW</p>' +
      '<p class="mine-sub mine-finding">Finding your match\u2026</p>';
    panel.hidden = false;
    relayout();
  }

  function renderInto(panel, d) {
    if (!d || !d.found) { panel.hidden = true; return; }

    if (d.searching) {
      panel.innerHTML =
        '<p class="mine-eyebrow">YOU\u2019RE IN</p>' +
        '<h2 class="mine-head">No one close enough yet</h2>' +
        '<p class="mine-sub">' + esc(d.pool) + ' people are in so far and nobody genuinely lines up with you ' +
        'yet. Rather than hand you a stranger you share nothing with, this stays empty until ' +
        'someone actually matches. It is checked again every time you open this page.</p>';
      panel.hidden = false;
      return;
    }

    if (d.pending || !d.match) {
      panel.innerHTML =
        '<p class="mine-eyebrow">YOU\u2019RE IN</p>' +
        '<h2 class="mine-head">Reading your Wrapped\u2026</h2>' +
        '<p class="mine-sub">Give it a minute and refresh. If it stays stuck, your link may ' +
        'have been from a different slide \u2014 just fill it in again with the right one.</p>';
      panel.hidden = false;
      return;
    }

    var m = d.match;
    var shared = (m.shared || []).map(function (a) {
      return '<li>' + esc(a) + '</li>';
    }).join('');

    // A shared #1 says the most, so it goes first. The rarity line gives the
    // pool's own number: "almost nobody listed Karan Aujla" read as a claim
    // about Karan Aujla, when all it meant was that few people here had him.
    var line = m.top
      ? 'You both have ' + esc(m.top) + ' at #1.'
      : m.sharedSongs && m.sharedSongs.length
        ? 'You both have \u201c' + esc(m.sharedSongs[0]) + '\u201d in your top songs.'
        : m.hook
          ? rareLine(m, true)
          : 'Same corner of the map.';

    panel.innerHTML =
      '<p class="mine-eyebrow">YOUR CLOSEST TASTE, RIGHT NOW</p>' +
      '<div class="mine-card">' +
        '<div class="mine-score">' + esc(m.score) + '<span>%</span></div>' +
        '<div class="mine-who">' +
          '<a class="mine-handle" href="' + esc(m.url) + '" target="_blank" rel="noopener">@' + esc(m.handle) + '</a>' +
          '<p class="mine-name">' + esc(m.name) + ' \u00b7 ' + (m.platform === 'instagram' ? 'Instagram' : 'X') + '</p>' +
        '</div>' +
      '</div>' +
      (shared ? '<p class="mine-label">YOU BOTH LISTEN TO</p><ul class="mine-shared">' + shared + '</ul>' : '') +
      '<p class="mine-line">' + line + '</p>' +
      (m.spotify ? '<p class="mine-blend"><a href="' + esc(m.spotify) + '" target="_blank" rel="noopener">Start a Blend with them \u2192</a></p>' : '') +
      '<p class="mine-share"><button type="button" id="shareMine">Share this</button>' +
      '<span class="mine-share-note" id="shareNote"></span></p>' +
      '<p class="mine-foot">Scored against all ' + esc(d.pool) + ' people in the pool just now. ' +
      'It can change as more arrive \u2014 check back.</p>';
    panel.hidden = false;
    wireShare(d);
  }

  function ask(handle, platform) {
    return fetch('api/me?handle=' + encodeURIComponent(handle) + '&platform=' + encodeURIComponent(platform), { cache: 'no-store' })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); });
  }

// ------------------------------------------------------- shareable card
  // Drawn in the browser rather than on the server: no image pipeline to keep
  // alive, and on a phone the Web Share sheet can hand the PNG straight to
  // Instagram or X. Falls back to a download plus copied text everywhere else.

  // The card is drawn synchronously so it can be handed to the share sheet
  // inside the tap itself. Anything awaited here — toBlob, a fetch — costs the
  // user gesture, and Safari then refuses to open the sheet at all.
  function drawCanvas(d) {
    var W = 1080, H = 1350;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var x = c.getContext('2d');
    var m = d.match;

    var INK = '#16161a', SOFT = '#5c6068', ACCENT = '#e8503a';
    var SERIF = 'Georgia, "Times New Roman", serif';
    var SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

    x.fillStyle = '#f2f6f9';
    x.fillRect(0, 0, W, H);
    var g = x.createRadialGradient(80, 0, 0, 80, 0, 900);
    g.addColorStop(0, 'rgba(226,232,176,.55)'); g.addColorStop(1, 'rgba(226,232,176,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    var g2 = x.createRadialGradient(1000, 160, 0, 1000, 160, 820);
    g2.addColorStop(0, 'rgba(173,208,234,.6)'); g2.addColorStop(1, 'rgba(173,208,234,0)');
    x.fillStyle = g2; x.fillRect(0, 0, W, H);

    var M = 90;
    x.textBaseline = 'alphabetic';

    x.font = '600 25px ' + SANS;
    x.fillStyle = SOFT;
    if ('letterSpacing' in x) x.letterSpacing = '7px';
    x.fillText('TASTE MATCH', M, 170);
    if ('letterSpacing' in x) x.letterSpacing = '0px';

    var clip = function (t, n) { t = String(t); return t.length > n ? t.slice(0, n - 1) + '\u2026' : t; };

    x.fillStyle = INK;
    x.font = '72px ' + SERIF;
    x.fillText(clip('@' + d.you.handle, 17), M, 300);
    x.fillStyle = SOFT;
    x.font = '44px ' + SERIF;
    x.fillText('\u00d7', M, 384);
    x.fillStyle = INK;
    x.font = '72px ' + SERIF;
    x.fillText(clip('@' + m.handle, 17), M + 62, 384);

    x.fillStyle = ACCENT;
    x.font = 'bold 230px ' + SANS;
    var pct = String(m.score);
    x.fillText(pct, M - 8, 640);
    var w = x.measureText(pct).width;
    x.font = 'bold 96px ' + SANS;
    x.fillText('%', M - 4 + w, 640);

    x.fillStyle = SOFT;
    x.font = '600 25px ' + SANS;
    if ('letterSpacing' in x) x.letterSpacing = '6px';
    x.fillText('YOU BOTH LISTEN TO', M, 740);
    if ('letterSpacing' in x) x.letterSpacing = '0px';

    var list = (m.shared || []).slice(0, 4);
    x.font = '46px ' + SANS;
    x.fillStyle = INK;
    for (var i = 0; i < list.length; i++) x.fillText(clip(list[i], 30), M, 822 + i * 66);
    if (!list.length) {
      x.fillStyle = SOFT;
      x.fillText('the same corner of the map', M, 822);
    }

    var line = m.top ? 'You both have ' + m.top + ' at #1'
      : (m.sharedSongs && m.sharedSongs.length)
        ? 'You both have \u201c' + m.sharedSongs[0] + '\u201d in your top songs'
        : m.hook ? rareLine(m, false) : '';
    if (line) {
      x.fillStyle = SOFT;
      x.font = '32px ' + SANS;
      x.fillText(clip(line, 54), M, 1130);
    }

    x.fillStyle = INK;
    x.font = '38px ' + SERIF;
    x.fillText('tastebudss.vercel.app', M, 1230);
    return c;
  }

  // data URL -> File, without awaiting anything.
  function fileFromCanvas(canvas) {
    // JPEG, not PNG: the same card is about 150KB instead of a megabyte, which
    // on phone data is the difference between sharing and giving up. It is flat
    // colour and text on a light ground, so there is nothing to see at 0.92.
    var url = canvas.toDataURL('image/jpeg', 0.92);
    var bin = atob(url.split(',')[1]);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { file: new File([bytes], 'tastebuds.jpg', { type: 'image/jpeg' }), url: url };
  }

  function shareText(d) {
    var m = d.match;
    return 'my taste twin is @' + m.handle + ' \u2014 ' + m.score + '% match' +
      ((m.shared && m.shared.length) ? ' (' + m.shared.slice(0, 3).join(', ') + ')' : '') +
      '\n\nfind yours: https://tastebudss.vercel.app';
  }

  var ready = { file: null, url: null };

  function prepareShare(d) {
    ready = { file: null, url: null };
    try {
      var made = fileFromCanvas(drawCanvas(d));
      ready.file = made.file;
      ready.url = made.url;
    } catch (e) { /* drawn again on tap if this failed */ }
  }

  function wireShare(d) {
    var btn = document.getElementById('shareMine');
    var note = document.getElementById('shareNote');
    if (!btn) return;

    prepareShare(d);

    btn.addEventListener('click', function () {
      // Drawn here if it wasn't already — still inside the tap, no awaiting.
      if (!ready.file) {
        try {
          var made = fileFromCanvas(drawCanvas(d));
          ready.file = made.file;
          ready.url = made.url;
        } catch (e) {}
      }

      // The image on its own. Passing text alongside it makes some apps post
      // the words and drop the picture, and the picture is the whole point.
      if (ready.file && navigator.canShare && navigator.canShare({ files: [ready.file] })) {
        navigator.share({ files: [ready.file] }).catch(function (err) {
          if (err && err.name !== 'AbortError') saveImage(note);
        });
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(shareText(d)).catch(function () {});
        }
        return;
      }

      saveImage(note);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareText(d)).then(function () {
          if (note) note.textContent += ' Caption copied too.';
        }, function () {});
      }
    });
  }

  function saveImage(note) {
    if (!ready.url) {
      if (note) note.textContent = 'Could not draw the image on this browser.';
      return;
    }
    var isIOS = /iP(hone|ad|od)/.test(navigator.userAgent);
    if (isIOS) {
      window.open(ready.url, '_blank');
      if (note) note.textContent = 'Press and hold the image to save it.';
      return;
    }
    var a = document.createElement('a');
    a.href = ready.url; a.download = 'tastebuds.jpg';
    document.body.appendChild(a); a.click(); a.remove();
    if (note) note.textContent = 'Saved to your downloads.';
  }

  // The done card needs exactly this, so it is shared rather than written twice.
  window.renderMineInto = function (el, d) { renderInto(el, d); };
  window.fetchMine = function () {
    var who = recall();
    if (!who || !who.handle) return Promise.resolve(null);
    return ask(who.handle, who.platform).then(function (r) { return r.ok ? r.d : null; });
  };

  window.loadMine = function () {
    var who = recall();
    if (!who || !who.handle) return;
    putMatchFirst();
    showFinding();
    ask(who.handle, who.platform)
      .then(function (res) {
        render(res.d);
        // The handle saved in this browser is not in the pool (cleared, or
        // typed wrong). Put the "already in?" lookup back so they can fix it.
        if (panel.hidden && line) line.hidden = false;
      })
      .catch(function () { panel.hidden = true; relayout(); });
  };

  // Anyone who signed up before this existed has nothing in their browser, and
  // a link in a DM should be able to carry the answer straight to them.
  var line = document.getElementById('alreadyLine');
  var openLink = document.getElementById('lookupOpen');
  var forms = Array.prototype.slice.call(document.querySelectorAll('[data-lookup]'));

  function hideLookup() {
    forms.forEach(function (f) { if (f.id === 'lookup') f.hidden = true; });
    if (line) line.hidden = true;
  }

  if (openLink) {
    openLink.addEventListener('click', function (e) {
      e.preventDefault();
      var hero = document.getElementById('lookup');
      if (!hero) return;
      hero.hidden = false;
      if (line) line.hidden = true;
      var input = hero.querySelector('input[name=handle]');
      if (input) input.focus();
    });
  }

  forms.forEach(function (form) {
    var errEl = form.querySelector('.lookup-err');
    var btn = form.querySelector('button');
    var label = btn ? btn.textContent : 'Find it';

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      var handle = String(fd.get('handle') || '').trim().replace(/^@+/, '').toLowerCase();
      var platform = fd.get('platform') === 'instagram' ? 'instagram' : 'x';
      if (!handle) return;
      errEl.hidden = true;
      btn.disabled = true;
      btn.textContent = 'Looking\u2026';

      ask(handle, platform)
        .then(function (res) {
          btn.disabled = false;
          btn.textContent = label;
          if (!res.ok || !res.d || res.d.found === false) {
            errEl.textContent = "We don't have that handle. Check the spelling, or try the other site?";
            errEl.hidden = false;
            return;
          }
          remember(handle, platform);
          hideLookup();
          putMatchFirst();
          render(res.d);
          var panel = document.getElementById('mine');
          if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
        })
        .catch(function () {
          btn.disabled = false;
          btn.textContent = label;
          errEl.textContent = 'Could not reach the server. Try again?';
          errEl.hidden = false;
        });
    });
  });

  // ?me=handle&platform=instagram — so a DM can link someone straight to theirs.
  var params = new URLSearchParams(location.search);
  var fromUrl = params.get('me');
  if (fromUrl) {
    var platFromUrl = params.get('platform') === 'instagram' ? 'instagram' : 'x';
    remember(fromUrl, platFromUrl);
  }

  if (recall()) hideLookup();
  loadMine();
})();

// ------------------------------------------------------ reading a card photo
// YouTube gives no per-user link to the Recap, only the cards, and plenty of
// Spotify people have the slide but would rather not paste a link. Either way
// the picture is read on the phone. The image is never uploaded.

(function () {
  var toggle = document.getElementById('srcToggle');
  var panel = document.getElementById('ytPanel');
  var bar = document.getElementById('step1');
  var helper = document.getElementById('helperSpotify');
  var spPanel = document.getElementById('spPanel');
  if (!toggle || !panel || !bar) return;

  var vocab = null;       // artist names already in the pool
  var songVocab = null;

  toggle.addEventListener('click', function (e) {
    var btn = e.target.closest('.src-opt');
    if (!btn) return;
    var src = btn.dataset.src;
    var sp = src === 'spotify', yt = src === 'ytmusic', am = src === 'applemusic';
    toggle.querySelectorAll('.src-opt').forEach(function (b) {
      var on = b === btn;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    bar.hidden = !sp;
    if (helper) helper.hidden = !sp;
    if (spPanel) spPanel.hidden = !sp;
    panel.hidden = !yt;
    var amPanel = document.getElementById('amPanel');
    if (amPanel) amPanel.hidden = !am;
    // The "get your Wrapped" prompt is Spotify's; YouTube people need theirs.
    var secS = document.getElementById('secSpotify');
    var secY = document.getElementById('secYt');
    var hintS = document.getElementById('spotifyHint');
    if (secS) secS.hidden = !sp;
    if (secY) secY.hidden = !yt;
    if (hintS) hintS.hidden = !sp;
    if (yt) loadVocab();
    if (am && typeof window.loadAppleAsk === 'function') window.loadAppleAsk();
  });

  function loadVocab() {
    if (vocab) return Promise.resolve();
    return fetch('api/vocab')
      .then(function (r) { if (!r.ok) throw new Error('vocab ' + r.status); return r.json(); })
      .then(function (d) {
        // An empty list is a failed load, not a pool with no artists in it.
        // Treating it as loaded would mark every name on a good read unknown.
        if (!d || !d.artists || !d.artists.length) return;
        vocab = Vocab.makeVocab(d.artists);
        songVocab = Vocab.makeVocab(d.songs || []);
      })
      .catch(function () { /* snapping is a bonus, not a requirement */ });
  }

  // Tesseract is about two megabytes, so it is fetched only when someone
  // actually picks a photo. People pasting a link never pay for it.
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.onload = resolve;
      s.onerror = function () { reject(new Error('could not load the reader')); };
      document.head.appendChild(s);
    });
  }

  // Bigger helps Tesseract, but only up to a point.
  function prepare(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        var scale = Math.min(2, Math.max(1, 1400 / img.width));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        var x = c.getContext('2d');
        x.drawImage(img, 0, 0, c.width, c.height);
        resolve({ canvas: c, width: c.width });
      };
      img.onerror = function () { reject(new Error('that file would not open as an image')); };
      img.src = URL.createObjectURL(file);
    });
  }

  // An artist name, finished if the card cut it off, then matched against
  // the names already in the pool.
  function artistFrom(a) {
    if (!vocab) return { name: a.replace(/\s*(…|\.{2,})\s*$/, ''), confidence: 'none', from: a };
    if (Vocab.isCut(a)) return Vocab.complete(a, vocab);
    return Vocab.snap(a, vocab);
  }

  // Song titles: YouTube writes some as "Artist - Title"; both cards cut long
  // ones off. A cut title is kept only if the pool can finish it.
  function songsFrom(list) {
    return (list || []).map(function (s) {
      var t = vocab ? Vocab.stripArtistPrefix(s, vocab) : s;
      if (Vocab.isCut(t)) {
        var done = songVocab ? Vocab.complete(t, songVocab, { min: 6 }) : null;
        return done && done.confidence !== 'none' ? done.name : '';
      }
      return songVocab ? Vocab.snap(t, songVocab).name : t;
    }).filter(Boolean);
  }

  /*
   * One reader, two places it lives: the YouTube Music panel and the
   * "upload the slide instead" option under the Spotify link box.
   */
  function cardReader(cfg) {
    var fileInput = document.getElementById(cfg.file);
    var status = document.getElementById(cfg.status);
    var check = document.getElementById(cfg.check);
    var fields = document.getElementById(cfg.fields);
    if (!fileInput || !status || !check || !fields) return;
    var last = { songs: [], genre: '', minutes: null };

    function say(msg, bad) {
      status.textContent = msg || '';
      status.hidden = !msg;
      status.className = 'yt-status' + (bad ? ' is-bad' : '');
    }

    // Hand off to the same sheet the link path uses, so name, handle and
    // consent are collected identically.
    function submit(artists) {
      if (typeof window.openSheetWith === 'function') {
        window.openSheetWith({
          artists: artists, songs: last.songs, source: cfg.source,
          genre: last.genre, minutes: last.minutes
        });
      } else {
        say('Got your artists, but the next step did not open. Reload and try again.', true);
      }
    }

    function showFields(artists) {
      fields.innerHTML = '';
      for (var i = 0; i < 5; i++) {
        var a = artists[i] || { name: '', confidence: 'none' };
        var input = document.createElement('input');
        input.type = 'text';
        input.value = a.name || '';
        input.placeholder = 'Artist ' + (i + 1);
        input.setAttribute('aria-label', 'Artist ' + (i + 1));
        if (a.confidence === 'none' && a.name) input.className = 'is-guess';
        fields.appendChild(input);
      }
      check.hidden = false;
    }

    check.addEventListener('submit', function (e) {
      e.preventDefault();
      var names = [].slice.call(fields.querySelectorAll('input'))
        .map(function (i) { return i.value.trim(); })
        .filter(Boolean);
      if (names.length < 3) { say('We need at least three artists.', true); return; }
      submit(names);
    });

    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      check.hidden = true;
      last = { songs: [], genre: '', minutes: null };
      say('Reading the ' + cfg.noun + '…');

      Promise.all([loadVocab(), loadTesseract()])
        .then(function () { return prepare(file); })
        .then(function (prepped) {
          say('Reading the ' + cfg.noun + '… this takes a few seconds the first time.');
          return Tesseract.recognize(prepped.canvas, 'eng')
            .then(function (res) { return { res: res, width: prepped.width }; });
        })
        // The names list is what rescues a messy read. If it failed to load on
        // the way in (a slow moment on the server), try once more now rather
        // than give up on a card we could have read.
        .then(function (out) { return vocab ? out : loadVocab().then(function () { return out; }); })
        .then(function (out) {
          var words = (out.res && out.res.data && out.res.data.words) || [];
          var got = YTCard.parse(words, out.width);

          // Last resort: look for a known artist inside each unsplit line,
          // using the names the pool already has.
          if (!got.found && got.raw && got.raw.length && vocab) {
            var found = got.raw
              .map(function (line) { return Vocab.findArtistIn(line, vocab, { minCount: 2 }); })
              .filter(Boolean)
              .map(function (g) { return g.name; });
            var uniq = found.filter(function (n, i) { return found.indexOf(n) === i; });
            if (uniq.length >= 3) {
              say('Got it — ' + uniq.join(', '));
              submit(uniq);
              return;
            }
          }

          if (!got.found) {
            // Put what it actually read on screen. Without it a failure is just
            // a shrug, and there is no way to tell a bad photo from a bad parser.
            if (got.raw && got.raw.length) console.warn('[tastebuds] read:', got.raw);
            say(got.note === 'columns did not separate'
              ? 'We could read the ' + cfg.noun + ' but not cleanly enough to tell the songs from the artists. It saw: “'
                + String(got.raw && got.raw[0] || '').slice(0, 48)
                + '”. Try a full screenshot rather than a crop, or type your top 5 artists instead.'
              : cfg.wrong, true);
            return;
          }

          var artists = got.artists.map(artistFrom);
          last.songs = songsFrom(got.songs);
          last.genre = got.genre || '';
          last.minutes = got.minutes || null;

          var sure = artists.filter(function (a) { return a.confidence !== 'none'; }).length;
          // A name the card cut off that the pool could not finish is a stem,
          // not a name. Never send one without asking.
          var stem = artists.some(function (a) { return a.confidence === 'none' && Vocab.isCut(a.from || ''); });
          // Names that read cleanly but are simply new to the pool are fine to
          // show for checking. Glued or overlong lines are not.
          var tidy = artists.every(function (a) { return a.name && a.name.length <= 40 && !YTCard.looksJoined(a.name); });

          // Most of the time the names land cleanly and we say nothing. The
          // fields only appear when something did not resolve, so the person
          // is asked exactly when it is worth asking.
          if (sure >= 4 && artists.length >= 4 && !stem) {
            say('Got it — ' + artists.map(function (a) { return a.name; }).join(', '));
            submit(artists.map(function (a) { return a.name; }));
          } else if (sure === 0 && vocab && !tidy) {
            // Nothing matched a name anyone in the pool has. Prefilling those
            // as a "fix anything wrong" list invites people to accept nonsense,
            // which is how five glued-together lines became somebody's artists.
            say('We read something off that ' + cfg.noun + ' but none of it looks like an artist. Type your top 5 instead — it only takes a moment.', true);
            showFields([]);
          } else {
            say('Some of these we were not sure about. Check them before we go on.');
            showFields(artists);
          }
        })
        .catch(function (err) {
          say((err && err.message) || 'Could not read that image. You can type your top 5 artists instead.', true);
        })
        // Picking the same file again should read it again.
        .then(function () { fileInput.value = ''; });
    });
  }

  cardReader({
    file: 'ytFile', status: 'ytStatus', check: 'ytCheck', fields: 'ytFields',
    source: 'ytmusic', noun: 'card',
    wrong: 'That card does not have a top artists list on it. Open your Recap and use the summary card — the one with top songs and top artists side by side.'
  });

  cardReader({
    file: 'spFile', status: 'spStatus', check: 'spCheck', fields: 'spFields',
    source: 'spotifycard', noun: 'slide',
    wrong: 'That slide does not have your top artists on it. Use the “Your Year in Music” slide — the one with top artists, top songs, minutes and genre.'
  });
})();

// ---------------------------------------------------- "request Apple Music"
// Apple Music isn't supported. People who want it leave an X or Instagram
// username as their vote; at 30 it gets built, and the usernames are who to
// tell. One vote per username, enforced on the server.

(function () {
  var panel = document.getElementById('amPanel');
  var form = document.getElementById('amForm');
  if (!panel || !form) return;
  var countEl = document.getElementById('amCount');
  var doneEl = document.getElementById('amDone');
  var errEl = form.querySelector('.lookup-err');
  var btn = form.querySelector('button');
  var KEY = 'tastebuds.asked.applemusic';

  function paint(d) {
    if (!d || typeof d.count !== 'number') return;
    var left = Math.max(0, d.goal - d.count);
    countEl.textContent = d.count >= d.goal
      ? d.count + ' people have asked. It’s happening.'
      : d.count + ' of ' + d.goal + ' have asked' + (left === 1 ? ' — one more and we build it.' : '.');
  }

  function asked(handle) {
    form.hidden = true;
    doneEl.textContent = 'You’ve asked as @' + handle + '. We’ll let you know.';
    doneEl.hidden = false;
  }

  window.loadAppleAsk = function () {
    try { var mine = localStorage.getItem(KEY); if (mine) asked(mine); } catch (e) { /* private mode */ }
    fetch('api/request?what=applemusic', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(paint)
      .catch(function () { /* the count is a nicety */ });
  };

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var fd = new FormData(form);
    var handle = String(fd.get('handle') || '').trim();
    if (!handle) return;
    errEl.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Sending…';
    fetch('api/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ what: 'applemusic', handle: handle, platform: fd.get('platform') })
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        btn.disabled = false;
        btn.textContent = 'Request';
        if (!res.ok) {
          errEl.textContent = (res.d && res.d.error) || 'Could not send that. Try again?';
          errEl.hidden = false;
          return;
        }
        try { localStorage.setItem(KEY, res.d.handle); } catch (e2) { /* fine */ }
        asked(res.d.handle);
        paint(res.d);
      })
      .catch(function () {
        btn.disabled = false;
        btn.textContent = 'Request';
        errEl.textContent = 'Could not reach the server. Try again?';
        errEl.hidden = false;
      });
  });

  // They can still get matched today by typing artists into the Spotify box.
  var typeLink = document.getElementById('amType');
  if (typeLink) typeLink.addEventListener('click', function (e) {
    e.preventDefault();
    var sp = document.querySelector('.src-opt[data-src="spotify"]');
    if (sp) sp.click();
    var input = document.getElementById('taste');
    if (input) {
      input.placeholder = 'Drake, SZA, Frank Ocean, …';
      input.focus();
    }
  });
})();
