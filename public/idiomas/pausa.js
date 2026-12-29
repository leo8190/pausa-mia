/*
 * Reproductor de la pausa en otros idiomas (/en/, /pt/…). Sin dependencias ni pedidos.
 * Habla con la voz del dispositivo; si no hay una del idioma, muestra las frases a tiempo.
 * Reparte los silencios para que la pausa dure lo que dice, sea cual sea la voz.
 */
(function () {
  'use strict';

  var data = JSON.parse(document.getElementById('pause-data').textContent);
  var synth =
    'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
      ? window.speechSynthesis
      : null;
  var byId = function (id) {
    return document.getElementById(id);
  };
  var choose = byId('choose');
  var player = byId('player');
  var finished = byId('finished');
  var phrase = byId('phrase');
  var toggle = byId('toggle');

  var START_LIMIT_MS = 5000;
  var MIN_GAP_MS = 2000;
  var LAST_GAP_MS = 4000;

  // Cada arranque, pausa o final invalida lo que haya quedado en camino.
  var turn = 0;
  var timers = [];
  var current = null;
  var utterance = null;
  var lock = null;

  // Códigos que usan los sistemas, del preferido al último. Nunca una voz de otro idioma.
  var VOICE_CODES = {
    en: ['en-us', 'en-gb', 'en-au', 'en'],
    pt: ['pt-br', 'pt'],
    'zh-Hans': ['zh-cn', 'zh-hans', 'cmn', 'zh-sg', 'zh-tw'],
    he: ['he', 'iw'],
    nb: ['nb', 'no'],
    'sr-Latn': ['sr'],
  }[data.lang] || [data.lang.toLowerCase()];

  function findVoice() {
    var voices = synth ? synth.getVoices() : [];
    for (var i = 0; i < VOICE_CODES.length; i += 1) {
      var matches = voices.filter(function (voice) {
        var code = voice.lang.toLowerCase().replace(/_/g, '-');
        return code === VOICE_CODES[i] || code.indexOf(VOICE_CODES[i] + '-') === 0;
      });
      // La del dispositivo antes que una por internet.
      var local = matches.filter(function (voice) {
        return voice.localService;
      });
      if (matches.length) return local[0] || matches[0];
    }
    return null;
  }

  function later(run, ms) {
    var mine = turn;
    timers.push(
      setTimeout(function () {
        if (mine === turn) run();
      }, ms),
    );
  }

  function interrupt() {
    turn += 1;
    timers.forEach(clearTimeout);
    timers = [];
    utterance = null;
    if (synth) synth.cancel();
  }

  function keepAwake(on) {
    if (!on) {
      if (lock) lock.release().catch(function () {});
      lock = null;
    } else if (navigator.wakeLock) {
      navigator.wakeLock.request('screen').then(
        function (granted) {
          if (current && !current.paused) lock = granted;
          else granted.release().catch(function () {});
        },
        function () {},
      );
    }
  }

  function elapsed() {
    return current.elapsedMs + (current.paused ? 0 : Date.now() - current.since);
  }

  function showProgress() {
    if (!current) return;
    byId('progress').style.width =
      Math.min(100, (elapsed() / current.totalMs) * 100) + '%';
    if (!current.paused) later(showProgress, 1000);
  }

  function readInstead() {
    current.voice = null;
    byId('no-voice').hidden = false;
    // Con voz, un lector de pantalla repetiría cada frase encima.
    phrase.setAttribute('aria-live', 'polite');
  }

  /** Silencio que toca después de una frase, según lo que falta decir. */
  function gapAfter(index) {
    var left = current.phrases.length - 1 - index;
    var free = current.totalMs - elapsed();
    // Leyendo, todas las frases duran lo mismo; con voz, la última deja un silencio corto.
    if (!current.voice) return Math.max(MIN_GAP_MS, free / (left + 1));
    if (left === 0) return Math.max(MIN_GAP_MS, Math.min(LAST_GAP_MS, free));
    var speech = (current.spokenMs / current.spoken) * left;
    return Math.max(MIN_GAP_MS, (free - LAST_GAP_MS - speech) / left);
  }

  function rest(ms) {
    current.gapEnds = Date.now() + ms;
    later(function () {
      current.gapEnds = 0;
      if (current.index + 1 < current.phrases.length) say(current.index + 1);
      else finish();
    }, ms);
  }

  function say(index) {
    current.index = index;
    phrase.textContent = current.phrases[index];
    if (!current.voice) {
      rest(gapAfter(index));
      return;
    }

    var mine = turn;
    var startedAt = 0;
    var over = false;
    var next = function () {
      if (mine !== turn || over) return;
      over = true;
      utterance = null;
      current.spoken += 1;
      current.spokenMs += Date.now() - startedAt;
      rest(gapAfter(index));
    };
    var fail = function () {
      if (mine !== turn || over) return;
      over = true;
      interrupt();
      readInstead();
      showProgress();
      rest(gapAfter(index));
    };

    // Global: algunos navegadores descartan la locución si nadie la retiene.
    utterance = new SpeechSynthesisUtterance(current.phrases[index]);
    utterance.voice = current.voice;
    utterance.lang = current.voice.lang;
    utterance.rate = 0.85;
    utterance.onstart = function () {
      if (mine !== turn || startedAt) return;
      startedAt = Date.now();
      // Hay voces que no avisan el final: no dejar la pausa colgada.
      later(next, 10000 + current.phrases[index].length * 250);
    };
    utterance.onend = function () {
      if (!startedAt) startedAt = Date.now();
      next();
    };
    utterance.onerror = fail;
    later(function () {
      if (!startedAt) fail();
    }, START_LIMIT_MS);
    try {
      if (synth.paused) synth.resume();
      synth.speak(utterance);
    } catch (error) {
      fail();
    }
  }

  function start(id) {
    interrupt();
    var pause = data.pauses[id];
    current = {
      phrases: pause.phrases,
      totalMs: pause.minutes * 60000,
      index: -1,
      elapsedMs: 0,
      since: Date.now(),
      paused: false,
      gapEnds: 0,
      gapLeft: 0,
      spoken: 0,
      spokenMs: 0,
      voice: null,
    };
    choose.hidden = true;
    finished.hidden = true;
    player.hidden = false;
    byId('no-voice').hidden = true;
    phrase.removeAttribute('aria-live');
    phrase.textContent = '';
    toggle.textContent = data.texts.pause;
    toggle.focus();
    keepAwake(true);
    showProgress();
    begin();
  }

  function begin() {
    var first = function () {
      current.voice = findVoice();
      if (!current.voice) readInstead();
      say(0);
    };
    // Algunos teléfonos cargan la lista de voces un momento después.
    if (synth && !synth.getVoices().length) later(first, 1500);
    else first();
  }

  function pauseOrResume() {
    if (!current) return;
    if (!current.paused) {
      current.elapsedMs = elapsed();
      current.gapLeft = current.gapEnds ? Math.max(0, current.gapEnds - Date.now()) : 0;
      current.paused = true;
      interrupt();
      keepAwake(false);
      toggle.textContent = data.texts.resume;
      return;
    }
    current.paused = false;
    current.since = Date.now();
    toggle.textContent = data.texts.pause;
    keepAwake(true);
    showProgress();
    // En un silencio sigue el silencio; a mitad de una frase, la frase de nuevo:
    // speechSynthesis.pause() no anda en Android.
    if (current.index < 0) begin();
    else if (current.gapEnds) rest(current.gapLeft);
    else say(current.index);
  }

  function leave() {
    interrupt();
    keepAwake(false);
    current = null;
    player.hidden = true;
    choose.hidden = false;
  }

  function finish() {
    leave();
    finished.hidden = false;
    finished.focus();
  }

  Array.prototype.forEach.call(
    document.querySelectorAll('[data-pause]'),
    function (button) {
      button.addEventListener('click', function () {
        start(button.getAttribute('data-pause'));
      });
    },
  );
  toggle.addEventListener('click', pauseOrResume);
  byId('end').addEventListener('click', function () {
    leave();
    choose.querySelector('button').focus();
  });
  // El navegador suelta la pantalla encendida al cambiar de pestaña.
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && current && !current.paused)
      keepAwake(true);
  });
  window.addEventListener('pagehide', function () {
    if (current && !current.paused) pauseOrResume();
  });
  // La lista de voces puede tardar: pedirla ya, para tenerla al tocar.
  if (synth) synth.getVoices();
})();
