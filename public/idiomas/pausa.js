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
  var RETRY_MS = 500;
  var SLEEP_MS = 10000;

  // Cada arranque, pausa o final invalida lo que haya quedado en camino.
  var turn = 0;
  var timers = [];
  var current = null;
  var utterance = null;
  var lock = null;
  var lockRequest = 0;

  // Códigos que usan los sistemas, del preferido al último. Nunca una voz de otro idioma.
  var VOICE_CODES = {
    en: ['en-us', 'en-gb', 'en-au', 'en'],
    pt: ['pt-br', 'pt'],
    'zh-Hans': ['zh-cn', 'zh-hans', 'cmn', 'zh-sg', 'zh-tw'],
    he: ['he', 'iw'],
    nb: ['nb', 'no'],
    'sr-Latn': ['sr'],
  }[data.lang] || [data.lang.toLowerCase()];

  // Voces de broma de Mac: suenan a chiste en una pausa.
  var JOKE_VOICES =
    /^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|junior|organ|pipe organ|ralph|superstar|trinoids|whisper|wobble|zarvox|fred|kathy)\b/i;
  // Voces de lectura rápida de Apple, muy robóticas: sólo si no hay otra.
  var ROBOTIC_VOICES = /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;

  // Apple traduce los nombres de las de broma («Good News» es «Buenas noticias» en un
  // sistema en español) y sólo las trae en inglés: ahí van primero las naturales conocidas.
  var NATURAL_ENGLISH =
    /^(samantha|alex|ava|allison|susan|zoe|joelle|evan|nathan|noelle|tom|nicky|aaron|daniel|kate|serena|jamie|oliver|stephanie|karen|lee|matilda|moira|tessa|rishi|google)\b/i;

  /** Sólo voces del dispositivo: una por internet necesitaría permiso, según la política. */
  function findVoice() {
    var best = null;
    var bestScore = -1;
    (synth ? synth.getVoices() : []).forEach(function (voice) {
      if (!voice.localService || JOKE_VOICES.test(voice.name)) return;
      var code = voice.lang.toLowerCase().replace(/_/g, '-');
      var order = VOICE_CODES.findIndex(function (wanted) {
        return code === wanted || code.indexOf(wanted + '-') === 0;
      });
      if (order < 0) return;
      var score =
        (ROBOTIC_VOICES.test(voice.name) ? 0 : 100) +
        (NATURAL_ENGLISH.test(voice.name) ? 40 : 0) +
        (voice.default ? 50 : 0) +
        (VOICE_CODES.length - order);
      if (score > bestScore) {
        best = voice;
        bestScore = score;
      }
    });
    return best;
  }

  /**
   * El teléfono se durmió y volvió: pausar, sin contar ese tiempo. Si no, la voz
   * arrancaría sola horas después y diría de corrido lo que faltaba.
   */
  function sleptAway() {
    var away = Date.now() - current.beat;
    if (current.paused || away < SLEEP_MS) return false;
    current.since += away;
    pauseOrResume();
    return true;
  }

  function later(run, ms) {
    var mine = turn;
    timers.push(
      setTimeout(function () {
        if (mine === turn && !(current && sleptAway())) run();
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
    // Cada pedido anula al anterior: el navegador puede contestar tarde.
    lockRequest += 1;
    var mine = lockRequest;
    if (lock) lock.release().catch(function () {});
    lock = null;
    if (!on || !navigator.wakeLock) return;
    navigator.wakeLock.request('screen').then(
      function (granted) {
        if (mine === lockRequest) lock = granted;
        else granted.release().catch(function () {});
      },
      function () {},
    );
  }

  function elapsed() {
    return current.elapsedMs + (current.paused ? 0 : Date.now() - current.since);
  }

  function showProgress() {
    if (!current) return;
    current.beat = Date.now();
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
      if (mine !== turn || over || sleptAway()) return;
      over = true;
      utterance = null;
      current.failures = 0;
      current.spoken += 1;
      current.spokenMs += Date.now() - startedAt;
      rest(gapAfter(index));
    };
    var fail = function () {
      if (mine !== turn || over || sleptAway()) return;
      over = true;
      interrupt();
      showProgress();
      current.failures += 1;
      // Un corte suelto no deja muda la pausa: quien tiene los ojos cerrados no se entera.
      if (current.failures < 2) {
        later(function () {
          say(index);
        }, RETRY_MS);
        return;
      }
      readInstead();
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
    var askedAt = Date.now();
    utterance.onend = function () {
      // Con la pestaña en silencio, Chrome da la frase por dicha en el acto, sin decirla.
      if (!startedAt && Date.now() - askedAt < 300) {
        fail();
        return;
      }
      if (!startedAt) startedAt = askedAt;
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
      failures: 0,
      beat: Date.now(),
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
    current.failures = 0;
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
    if (hasOffers) byId('share-status').textContent = '';
    finished.hidden = false;
    finished.focus();
  }

  function twoDigits(value) {
    return (value < 10 ? '0' : '') + value;
  }

  /** Hora local sin zona: el calendario usa la de la persona. */
  function calendarStamp(date) {
    return (
      date.getFullYear() +
      twoDigits(date.getMonth() + 1) +
      twoDigits(date.getDate()) +
      'T' +
      twoDigits(date.getHours()) +
      twoDigits(date.getMinutes()) +
      '00'
    );
  }

  /** Mañana a esta hora: un solo aviso, sin repetición y sin decir qué pausa se hizo. */
  function calendarFile(now) {
    // Para abajo a 5 minutos: nunca salta de día.
    var at = function (minutes) {
      return calendarStamp(
        new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() + 1,
          now.getHours(),
          Math.floor(now.getMinutes() / 5) * 5 + minutes,
        ),
      );
    };
    var title = data.texts.title.replace(/([\\;,])/g, '\\$1');
    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Pausa Mia//Recordatorio//' + data.lang.toUpperCase(),
      'BEGIN:VEVENT',
      'UID:' + at(0) + '@pausa-mia',
      'DTSTAMP:' + now.toISOString().replace(/[-:]|\.\d+/g, ''),
      'DTSTART:' + at(0),
      'DTEND:' + at(10),
      // El renglón partido deja lugar: el formato pide menos de 75 bytes por línea.
      'SUMMARY:\r\n ' + title,
      'DESCRIPTION:' + data.url,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:\r\n ' + title,
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ].join('\r\n');
  }

  function remind() {
    var file = new Blob([calendarFile(new Date())], {
      type: 'text/calendar;charset=utf-8',
    });
    var link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'pausa-mia.ics';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    // Algunos navegadores leen el archivo después del toque.
    setTimeout(function () {
      URL.revokeObjectURL(link.href);
    }, 60000);
  }

  function copyLink() {
    var status = byId('share-status');
    var show = function (text) {
      status.textContent = text;
    };
    if (!navigator.clipboard) {
      show(data.url);
      return;
    }
    navigator.clipboard.writeText(data.url).then(
      function () {
        show(data.texts.copied);
      },
      function () {
        show(data.url);
      },
    );
  }

  /** La página no manda nada: abre el menú del teléfono o copia el enlace. */
  function share() {
    byId('share-status').textContent = '';
    if (!navigator.share) {
      copyLink();
      return;
    }
    navigator.share({ title: data.texts.title, url: data.url }).catch(function (error) {
      // Cerrar el menú sin elegir no es una falla.
      if (error.name !== 'AbortError') copyLink();
    });
  }

  // Adentro de estas apps el archivo no baja. Misma lista que src/lib/inAppBrowser.ts.
  var IN_APP =
    /Instagram|FBAN|FBAV|FB_IAB|Barcelona|musical_ly|BytedanceWebview|TikTok|Snapchat|LinkedInApp|Twitter for|MicroMessenger|\bLine\/|Android.*; wv\)/i;
  // Página y script se guardan por separado unos minutos: uno viejo con otro nuevo no
  // puede romper la pausa ni mostrar botones que no hacen nada.
  var hasOffers = Boolean(byId('tomorrow') && data.url);
  if (hasOffers) {
    byId('tomorrow').hidden = IN_APP.test(navigator.userAgent);
    byId('remind').addEventListener('click', remind);
    byId('share').hidden = false;
    byId('share').addEventListener('click', share);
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
  // Con el teléfono bloqueado o en otra pestaña el reloj no es confiable: pausar.
  function pauseIfHidden() {
    if (current && !current.paused) pauseOrResume();
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') pauseIfHidden();
  });
  window.addEventListener('pagehide', pauseIfHidden);
  // La lista de voces puede tardar: pedirla ya, para tenerla al tocar.
  if (synth) synth.getVoices();
})();
