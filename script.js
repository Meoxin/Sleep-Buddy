// =====================================================
//  SLEEP BUDDY  -  all the logic lives in this file
// =====================================================

// iOS/Safari: play sound like a music app, not like a muted system sound
if (navigator.audioSession) navigator.audioSession.type = "playback";

// ---------- Shortcuts ----------
const $ = (id) => document.getElementById(id);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// ---------- Things you can edit: the character's lines ----------
// {time} gets replaced with the real time on your device.

const TAP_LINES = [
  "Hm? Oh, hi. I was just resting my eyes.",
  "Don't poke me. I'm saving energy for bedtime.",
  "Did you drink some water today?",
  "Five more minutes... then bed, okay?",
  "Stretch your shoulders. Yes, right now."
];

const DAY_GREETINGS = {
  morning:   ["Good morning! Set your alarm whenever you're ready."],
  afternoon: ["Afternoon already? Don't forget to rest your eyes."],
  evening:   ["Evening. Almost time to wind down, isn't it?"],
  night:     ["It's getting late. Shall we go to bed?"],
  latenight: ["It's very late... let's go to sleep, okay?"]
};

const BEDTIME_LINES = {
  latenight: [   // 12:00 AM - 3:59 AM
    "It's {time}. You're up so late again... come here, get under the blanket.",
    "{time}. Your future self is going to be annoyed. Sleep, now."
  ],
  scold: [       // 4:00 AM - 5:59 AM
    "It's {time}?! The sun is almost up. Lie down RIGHT now. I'm not joking.",
    "{time} in the morning... Do you even know what sleep is? Go. To. Bed."
  ],
  morning: [     // 6:00 AM - 11:59 AM
    "Going to bed at {time} in the morning? Long night, huh. Rest well.",
    "{time}... the day is just starting, but okay. Sleep tight."
  ],
  nap: [         // 12:00 PM - 4:59 PM
    "A nap at {time}? Perfect. Just don't sleep past dinner.",
    "{time}. A cozy afternoon nap sounds wonderful. Scoot over."
  ],
  evening: [     // 5:00 PM - 8:59 PM
    "It's only {time}. Early bedtime? Fine, I'll keep you company.",
    "{time}... tired already? Okay. Come rest."
  ],
  cozy: [        // 9:00 PM - 11:59 PM
    "It's {time}. Perfect bedtime. Lights out, sleep tight.",
    "{time}. Good timing. Lie down, I'll keep watch."
  ]
};

const MORNING_GREETINGS = [
  "Good morning! You made it. I kept your spot warm.",
  "Morning! Did you sleep okay? Drink some water first.",
  "Rise and shine. The day is waiting, but slowly, okay?",
  "Good morning... five more minutes? No? Fine, let's go.",
  "You're awake! I'm proud of you. Now stretch."
];

// ---------- Music / ambient sounds ----------
// "make" functions are further down. To add your own lofi tracks,
// put .mp3 files in an "audio" folder and add lines like:
//   lofi1: { label: "Lofi 1", file: "audio/lofi1.mp3" },
const SOUNDS = {
  rain: { label: "Soft rain",  make: makeRain },
  wind: { label: "Night wind", make: makeWind },
  fire: { label: "Fireplace",  make: makeFire },
  off:  { label: "Silence" }
};

// =====================================================
//  Time helpers
// =====================================================
function timeText(date) {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function dayPart(hour) {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 21) return "evening";
  if (hour >= 21) return "night";
  return "latenight";
}

function bedtimeKey(hour) {
  if (hour < 4) return "latenight";
  if (hour < 6) return "scold";
  if (hour < 12) return "morning";
  if (hour < 17) return "nap";
  if (hour < 21) return "evening";
  return "cozy";
}

// Next time the alarm will go off, as a timestamp. null if no alarm set.
function nextAlarmTime(now) {
  const value = $("alarm-time").value;          // "07:00"
  if (!value) return null;
  const [h, m] = value.split(":").map(Number);
  const target = new Date(now);
  target.setHours(h, m, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  return target.getTime();
}

function durationText(ms) {
  const totalMin = Math.round(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h + "h " + m + "m";
}

// =====================================================
//  Clock (updates once a minute to save battery)
// =====================================================
function updateClock() {
  $("clock").textContent = timeText(new Date());
}

function clockLoop() {
  updateClock();
  const msToNextMinute = 60000 - (Date.now() % 60000) + 50;
  setTimeout(clockLoop, msToNextMinute);
}

// =====================================================
//  Audio engine (sounds are made by code, no files needed)
// =====================================================
let ctx = null;
let master = null;
let stopAmbient = null;
const noiseCache = {};

function getCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: "playback" });
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    // Safari trick: play one tiny silent sound inside the tap to "unlock" audio
    const silent = ctx.createBufferSource();
    silent.buffer = ctx.createBuffer(1, 1, 22050);
    silent.connect(ctx.destination);
    silent.start(0);
  }
  if (ctx.state !== "running") ctx.resume();
  return ctx;
}

function noiseBuffer(type) {
  if (noiseCache[type]) return noiseCache[type];
  const length = Math.floor(ctx.sampleRate * 4);
  const fade = Math.floor(ctx.sampleRate * 0.5);      // blend the loop seam
  const raw = new Float32Array(length + fade);
  let last = 0;
  for (let i = 0; i < raw.length; i++) {
    const white = Math.random() * 2 - 1;
    if (type === "brown") {
      last = (last + 0.02 * white) / 1.02;
      raw[i] = last * 3.5;
    } else {
      raw[i] = white;
    }
  }
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = raw[i];
  for (let i = 0; i < fade; i++) {                    // fade the end into the start
    const t = i / fade;
    data[i] = raw[i] * Math.sqrt(t) + raw[length + i] * Math.sqrt(1 - t);
  }
  noiseCache[type] = buffer;
  return buffer;
}

function noiseSource(type) {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(type);
  source.loop = true;
  source.start();
  return source;
}

function makeRain() {
  const src = noiseSource("white");
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 500;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 3500;
  const gain = ctx.createGain();
  gain.gain.value = 0.3;
  src.connect(hp); hp.connect(lp); lp.connect(gain); gain.connect(master);
  return () => { src.stop(); gain.disconnect(); };
}

function makeWind() {
  const src = noiseSource("brown");
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 500;
  // a slow wobble makes the wind rise and fall
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.12;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 250;
  lfo.connect(lfoGain); lfoGain.connect(lp.frequency); lfo.start();
  const gain = ctx.createGain();
  gain.gain.value = 0.8;
  src.connect(lp); lp.connect(gain); gain.connect(master);
  return () => { src.stop(); lfo.stop(); gain.disconnect(); };
}

function makeFire() {
  const src = noiseSource("brown");
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 400;
  const gain = ctx.createGain();
  gain.gain.value = 0.6;
  src.connect(lp); lp.connect(gain); gain.connect(master);

  let alive = true;
  function crackle() {
    if (!alive) return;
    const pop = ctx.createBufferSource();
    pop.buffer = noiseBuffer("white");
    const popGain = ctx.createGain();
    popGain.gain.value = 0.15 + Math.random() * 0.3;
    pop.connect(popGain); popGain.connect(master);
    pop.start(ctx.currentTime, Math.random() * 3, 0.03 + Math.random() * 0.04);
    setTimeout(crackle, 80 + Math.random() * 900);
  }
  crackle();
  return () => { alive = false; src.stop(); gain.disconnect(); };
}

function playAmbient() {
  stopSound();
  const choice = SOUNDS[$("sound").value];
  if (!choice) return;
  getCtx();
  if (choice.make) {
    stopAmbient = choice.make();
  } else if (choice.file) {
    const audio = new Audio(choice.file);
    audio.loop = true;
    audio.volume = 0.6;
    audio.play();
    stopAmbient = () => audio.pause();
  }
}

function stopSound() {
  if (stopAmbient) { stopAmbient(); stopAmbient = null; }
}

// ---------- Alarm chime ----------
let alarmTimer = null;
let alarmStep = 0;

function chime(volume) {
  const c = getCtx();
  [659.25, 783.99, 987.77].forEach((freq, i) => {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const t = c.currentTime + i * 0.35;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    osc.connect(gain); gain.connect(master);
    osc.start(t); osc.stop(t + 1);
  });
}

// starts gentle and gets louder every few seconds
function alarmChime() {
  const volume = Math.min(0.3 + alarmStep * 0.08, 0.9);
  alarmStep++;
  chime(volume);
}

function startAlarmSound() {
  alarmStep = 0;
  alarmChime();
  alarmTimer = setInterval(alarmChime, 3000);
}

function stopAlarmSound() {
  clearInterval(alarmTimer);
  alarmTimer = null;
}

// =====================================================
//  Keep-screen-on (helps the alarm work reliably)
// =====================================================
let wakeLock = null;

async function lockScreen() {
  if (!$("awake").checked || !("wakeLock" in navigator)) return;
  try { wakeLock = await navigator.wakeLock.request("screen"); } catch (e) {}
}

function unlockScreen() {
  if (wakeLock) { wakeLock.release(); wakeLock = null; }
}

// =====================================================
//  The 4 phases
// =====================================================
let phase = "day";
let alarmAt = null;
let alarmCheckTimer = null;
let lightsOutTimer = null;

function say(text) {
  $("bubble-text").textContent = text;
}

function setPhase(name) {
  phase = name;
  document.body.dataset.phase = name;
  $("scene").classList.toggle("sleeping", name === "bedtime" || name === "night");
}

// ---- Phase 1: Day ----
function goDay() {
  stopSound();
  stopAlarmSound();
  unlockScreen();
  clearInterval(alarmCheckTimer);
  clearTimeout(lightsOutTimer);
  document.body.classList.remove("ringing");
  setPhase("day");
  say(pick(DAY_GREETINGS[dayPart(new Date().getHours())]));
}

// ---- Phase 2: Bedtime ----
function goBedtime() {
  getCtx();                // must happen inside a tap so the phone allows sound
  playAmbient();
  lockScreen();

  const now = new Date();
  alarmAt = nextAlarmTime(now);
  setPhase("bedtime");

  let line = pick(BEDTIME_LINES[bedtimeKey(now.getHours())]).replace("{time}", timeText(now));
  if (alarmAt) {
    const left = alarmAt - now.getTime();
    line += " Your alarm is in " + durationText(left) + ".";
    if (left < 5 * 3600000) line += " That's not a lot of sleep...";
  } else {
    line += " No alarm set, so sleep in.";
  }
  say(line);

  // After 10 seconds, the lights go out by themselves
  lightsOutTimer = setTimeout(goNight, 10000);
}

// ---- Phase 3: Night mode ----
function goNight() {
  clearTimeout(lightsOutTimer);
  setPhase("night");
  say("Zzz...");
  clearInterval(alarmCheckTimer);
  alarmCheckTimer = setInterval(checkAlarm, 5000);
}

// ---- Phase 4: Morning ----
function checkAlarm() {
  if (alarmAt && Date.now() >= alarmAt && !document.body.classList.contains("ringing")) {
    goMorning();
  }
}

function goMorning() {
  clearInterval(alarmCheckTimer);
  clearTimeout(lightsOutTimer);
  alarmAt = null;
  stopSound();
  setPhase("morning");
  document.body.classList.add("ringing");
  say("Wake up... it's " + timeText(new Date()) + ". Tap the screen to stop the alarm.");
  startAlarmSound();
}

function stopRinging() {
  stopAlarmSound();
  document.body.classList.remove("ringing");
  unlockScreen();
  say(pick(MORNING_GREETINGS));
}

// =====================================================
//  Buttons and taps
// =====================================================
$("sleep-btn").addEventListener("click", goBedtime);
$("skip-btn").addEventListener("click", goNight);
$("cancel-btn").addEventListener("click", goDay);
$("day-btn").addEventListener("click", goDay);

// Tap anywhere to stop the alarm
document.addEventListener("click", () => {
  if (document.body.classList.contains("ringing")) stopRinging();
});

// Test button: plays 3 soft notes and tells you what the sound engine is doing
$("test-btn").addEventListener("click", () => {
  getCtx();
  chime(0.5);
  ctx.resume().then(() => {
    say("Sound engine: " + ctx.state + ". You should hear 3 soft notes. If not, check the volume and silent mode.");
  });
});

// Poke the character in the daytime
$("character").addEventListener("click", () => {
  if (phase === "day") say(pick(TAP_LINES));
});

// Change sound while sleeping -> switch it live
$("sound").addEventListener("change", () => {
  localStorage.setItem("sb-sound", $("sound").value);
  if (phase === "bedtime" || phase === "night") playAmbient();
});
$("alarm-time").addEventListener("change", () => {
  localStorage.setItem("sb-alarm", $("alarm-time").value);
});
$("awake").addEventListener("change", () => {
  localStorage.setItem("sb-awake", $("awake").checked ? "1" : "0");
});

// When you come back to the app, re-check things right away
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    updateClock();
    if (ctx && ctx.state !== "running") ctx.resume();
    if (phase === "bedtime" || phase === "night") {
      lockScreen();       // the browser drops the lock when the app is hidden
      checkAlarm();
    }
  }
});

// =====================================================
//  Start-up
// =====================================================
function init() {
  // fill the sound dropdown
  for (const key in SOUNDS) {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = SOUNDS[key].label;
    $("sound").appendChild(option);
  }

  // remember your settings
  $("sound").value = localStorage.getItem("sb-sound") || "rain";
  $("alarm-time").value = localStorage.getItem("sb-alarm") || "07:00";
  $("awake").checked = localStorage.getItem("sb-awake") !== "0";

  clockLoop();
  goDay();

  // Offline support (skipped while you're developing in Codespaces)
  const developing = location.hostname === "localhost" || location.hostname.includes("github.dev");
  if ("serviceWorker" in navigator && !developing) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

init();
