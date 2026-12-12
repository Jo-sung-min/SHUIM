import type { BufferGeometry } from "three";
import { assetUrl } from "../assets";
import { FieldRecording } from "./field-recording";
import type { MapId } from "./maps";

type Cue = { at: number; rate: number };
type Position = { x: number; y: number; z: number };
const MUTED_KEY = "sorow:fireworks-muted";
// 50% retains the field recording and firework levels heard before the slider existed.
const DEFAULT_FIELD_VOLUME = 50;
const BOOM_URL = "/beach/fx/firework-boom-v1.mp3";
const DISTANT_SURF = 0.12;
/** Served by the app itself rather than the CDN, so it can be replaced without a media upload. */
const ONSEN_WATER_URL = "/audio/onsen-water-v1.mp3";
/** Mirrors ONSEN_BATHS in onsen-rest.ts, which would bring three.js-bound code into this audio module. */
const ONSEN_WATER_CENTERS = [[0, 45], [-7.6, 55], [7.6, 55]] as const;
const ONSEN_WATER_FULL = 6.5, ONSEN_WATER_REACH = 15;
const UYUNI_MUSIC_KEY = "sorow:uyuni-background-volume";
const DEFAULT_UYUNI_MUSIC_VOLUME = 25;

function readPercent(key: string, fallback: number) {
  const saved = localStorage.getItem(key);
  return saved != null && /^(?:0|[1-9]\d?|100)$/.test(saved) ? Number(saved) : fallback;
}

function approachLevel(current: number, target: number, blend: number) {
  return Math.abs(target - current) < .001 ? target : current + (target - current) * blend;
}

/** The primary flash particles carry the actual detonation time and world position of every shell. */
export function fireworkSoundCues(geometry: BufferGeometry, listener: Position, start: number, seed: number): Cue[] {
  const timing = geometry.getAttribute("timing"), position = geometry.getAttribute("position"), detail = geometry.getAttribute("detail");
  const flashes: number[] = [];
  for (let i = 0; i < timing.count; i++) {
    if (timing.getW(i) !== 3 || detail.getX(i) < 3) continue; // Only the main shell produces a report.
    const distance = Math.hypot(position.getX(i) - listener.x, position.getY(i) - listener.y, position.getZ(i) - listener.z);
    flashes.push(start + timing.getX(i) * 1000 + Math.min(1200, distance / 343 * 1000));
  }
  flashes.sort((a, b) => a - b);
  const cues: Cue[] = [];
  let lastBoom = -Infinity;
  for (const at of flashes) {
    if (at - lastBoom < 750) continue; // A group of simultaneous shells is heard as one distant report.
    lastBoom = at;
    const rate = 0.92 + ((seed % 17 + cues.length * 2) % 17) / 100;
    cues.push({ at, rate });
  }
  return cues;
}

export class FireworkAudio {
  muted = false;
  private context: AudioContext | null = null;
  private boom: AudioBuffer | null = null;
  private voices = new Map<AudioBufferSourceNode, GainNode>();
  private cues: Cue[] = [];
  private clockOffset = 0;
  private loading = false;
  private retryAfter = 0;
  private abort = new AbortController();
  private disposed = false;
  private listener: Position;
  private readonly recording: FieldRecording | null;
  private readonly bambooDay: FieldRecording | null;
  private readonly indoorRain: FieldRecording | null;
  private readonly crackle: FieldRecording | null;
  private readonly onsenWater: FieldRecording | null;
  private readonly uyuniMusic: FieldRecording | null;
  private musicPercent = DEFAULT_UYUNI_MUSIC_VOLUME;
  private roomMusicPlaying = false;
  private readonly volumeKey: string;
  private backgroundGain: number;
  private bambooDayGain = 0;
  private bambooNightTarget: number | null = null;
  private indoorRainGain = 0;
  private fireGain = 0;
  private fireInRange = false;
  private onsenGain = 0;
  private onsenInRange = false;
  private unlocked = false;
  private sceneRunning: boolean;
  private volume = DEFAULT_FIELD_VOLUME;
  private lastAudibleVolume = DEFAULT_FIELD_VOLUME;
  get fieldVolume() { return this.volume; }
  get uyuniMusicVolume() { return this.musicPercent; }

  constructor(listener: Position, map: MapId = "uyuni", running = true) {
    this.listener = listener;
    this.sceneRunning = running;
    this.backgroundGain = map === "beach" ? DISTANT_SURF : map === "garden" ? 0 : 1;
    this.volumeKey = `sorow:${map}-field-volume`;
    const coastal = map === "beach" || map === "seahideout";
    this.recording = map === "bamboo" ? new FieldRecording("/beach/fx/bamboo-field-crickets-v3.mp3")
      : coastal ? new FieldRecording("/beach/fx/beach-shore-waves-v1.mp3")
      : map === "garden" ? new FieldRecording("/beach/fx/garden-rain-outdoor-v1.mp3") : null;
    this.bambooDay = map === "bamboo" ? new FieldRecording("/beach/fx/bamboo-field-wind-day-v1.mp3") : null;
    this.indoorRain = map === "garden" ? new FieldRecording("/beach/fx/garden-rain-indoor-v1.mp3") : null;
    this.crackle = coastal ? new FieldRecording("/beach/fx/beach-campfire-crackle-v1.mp3") : null;
    this.onsenWater = map === "beach" ? new FieldRecording(ONSEN_WATER_URL, 0.62) : null;
    this.uyuniMusic = map === "uyuni" ? new FieldRecording("/beach/fx/uyuni-calm-night-v1.mp3", 1) : null;
    try {
      this.muted = localStorage.getItem(MUTED_KEY) === "1";
      if (this.recording) {
        this.volume = readPercent(this.volumeKey, this.muted ? 0 : DEFAULT_FIELD_VOLUME);
        this.muted = this.volume === 0;
        if (!this.muted) this.lastAudibleVolume = this.volume;
      }
      if (this.uyuniMusic) this.musicPercent = readPercent(UYUNI_MUSIC_KEY, DEFAULT_UYUNI_MUSIC_VOLUME);
    } catch { /* The current visit can still play sound. */ }
    this.recording?.setVolume(this.volume / DEFAULT_FIELD_VOLUME * this.backgroundGain);
    this.bambooDay?.setVolume(0);
    this.indoorRain?.setVolume(0);
    this.crackle?.setVolume(0);
    this.onsenWater?.setVolume(0);
    this.uyuniMusic?.setVolume(this.musicPercent / 100);
    // A spectator's ordinary tap or key press can also unlock audio on mobile browsers.
    window.addEventListener("pointerup", this.onGesture, true);
    window.addEventListener("keydown", this.onGesture, true);
    document.addEventListener("visibilitychange", this.onVisibility);
  }

  private onGesture = (event: Event) => {
    if (!event.isTrusted || this.disposed || document.hidden) return;
    this.unlocked = true;
    this.resumeAudio();
  };

  private resumeAudio() {
    if (!this.unlocked || this.disposed || document.hidden || !this.sceneRunning) return;
    const playMusic = this.uyuniMusic && !this.roomMusicPlaying && this.musicPercent > 0;
    if (this.muted && !playMusic) return;
    const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Audio) try {
      this.context ??= new Audio();
      if (this.context.state !== "running") void this.context.resume().catch(() => {});
    } catch { /* Visual fireworks also work when audio is unavailable. */ }
    if (!this.muted) {
      if (this.backgroundGain > 0) this.recording?.resume(this.context);
      if (this.bambooDayGain > 0) this.bambooDay?.resume(this.context);
      if (this.indoorRainGain > 0) this.indoorRain?.resume(this.context);
      if (this.fireInRange) this.crackle?.resume(this.context);
      if (this.onsenInRange) this.onsenWater?.resume(this.context);
    }
    if (playMusic) this.uyuniMusic?.resume(this.context);
  }

  setUyuniMusicVolume(percent: number) {
    if (!this.uyuniMusic || this.disposed || !Number.isFinite(percent)) return;
    this.musicPercent = Math.max(0, Math.min(100, Math.round(percent)));
    try { localStorage.setItem(UYUNI_MUSIC_KEY, String(this.musicPercent)); } catch { /* Applies for this visit. */ }
    this.uyuniMusic.setVolume(this.musicPercent / 100);
    if (this.musicPercent === 0) this.uyuniMusic.pause();
    else this.resumeAudio();
  }

  setRoomMusicPlaying(playing: boolean) {
    if (!this.uyuniMusic || this.disposed || this.roomMusicPlaying === playing) return;
    this.roomMusicPlaying = playing;
    if (playing) this.uyuniMusic.pause();
    else this.resumeAudio();
  }

  /** The scene's deep-night curve reaches 1 at 20:00 and fades away at dawn. */
  setBambooNight(amount: number) {
    if (!this.bambooDay || !this.recording || this.disposed || !Number.isFinite(amount)) return;
    const night = Math.max(0, Math.min(1, amount));
    if (this.bambooNightTarget === null) {
      // Set the arrival sound before the first gesture, without fetching the other loop.
      this.backgroundGain = night;
      this.bambooDayGain = 1 - night;
      const scale = this.volume / DEFAULT_FIELD_VOLUME;
      this.recording.setVolume(night * scale);
      this.bambooDay.setVolume((1 - night) * scale);
    }
    this.bambooNightTarget = night;
  }

  /** A short transition also covers an administrator jumping directly between day and night. */
  updateBambooSound(dt: number) {
    if (!this.bambooDay || !this.recording || this.disposed || this.bambooNightTarget === null || !Number.isFinite(dt)) return;
    const blend = 1 - Math.exp(-Math.min(.2, Math.max(0, dt)) / .65);
    const night = approachLevel(this.backgroundGain, this.bambooNightTarget, blend);
    if (night === this.backgroundGain) return;
    const day = 1 - night, scale = this.volume / DEFAULT_FIELD_VOLUME;
    const audible = this.unlocked && !this.muted && this.sceneRunning && !document.hidden;
    this.recording.setVolume(night * scale);
    this.bambooDay.setVolume(day * scale);
    if (night === 0) this.recording.pause();
    else if (this.backgroundGain === 0 && audible) this.recording.resume(this.context);
    if (day === 0) this.bambooDay.pause();
    else if (this.bambooDayGain === 0 && audible) this.bambooDay.resume(this.context);
    this.backgroundGain = night;
    this.bambooDayGain = day;
  }

  /** The cliff muffles the surf. Only within two metres of the hearth does its crackle rise above the waves. */
  updateHideoutSound(person: { x: number; z: number }, fire: { x: number; z: number }, dt: number) {
    if (!this.crackle || !this.recording || this.disposed || !Number.isFinite(dt) || dt <= 0 || !Number.isFinite(person.x)) return;
    const blend = Math.min(1, 3 * dt);
    const outside = Math.max(0, Math.min(1, (person.x - 4) / 6));
    const wave = approachLevel(this.backgroundGain, .23 + .65 * outside, blend);
    if (wave !== this.backgroundGain) {
      this.backgroundGain = wave;
      this.recording.setVolume(wave * this.volume / DEFAULT_FIELD_VOLUME);
    }
    const distance = Math.hypot(person.x - fire.x, person.z - fire.z);
    const t = Number.isFinite(distance) ? Math.max(0, 1 - distance / 5) : 0;
    this.updateCrackle(.35 * t * t * (3 - 2 * t), blend);
  }

  /** The beach tide line is near z=-1. The fire and listener use the same XZ world coordinates. */
  updateBeachSound(person: { x: number; z: number }, fire: { x: number; z: number }, logs: number, dt: number) {
    if (!this.crackle || !this.recording || this.disposed || !Number.isFinite(dt) || !Number.isFinite(person.z)) return;
    const scale = this.volume / DEFAULT_FIELD_VOLUME;
    const blend = 1 - Math.exp(-Math.min(.2, Math.max(0, dt)) / .35);
    const waveTarget = DISTANT_SURF + (1 - DISTANT_SURF) * Math.exp(-Math.max(0, person.z - 1) / 22);
    const wave = approachLevel(this.backgroundGain, waveTarget, blend);
    if (wave !== this.backgroundGain) { this.backgroundGain = wave; this.recording.setVolume(wave * scale); }

    // The spring grows as a visitor nears any of the baths and fades out again toward the beach.
    const spring = Math.min(...ONSEN_WATER_CENTERS.map(([x, z]) => Math.hypot(person.x - x, person.z - z)));
    const nearSpring = Math.max(0, Math.min(1, (ONSEN_WATER_REACH - spring) / (ONSEN_WATER_REACH - ONSEN_WATER_FULL)));
    const springTarget = Number.isFinite(spring) ? nearSpring * nearSpring * (3 - 2 * nearSpring) : 0;
    const springLevel = approachLevel(this.onsenGain, springTarget, blend);
    if (springLevel !== this.onsenGain) { this.onsenGain = springLevel; this.onsenWater?.setVolume(springLevel * scale); }
    const springAudible = springTarget >= .025 || (this.onsenInRange && springLevel > .004);
    if (this.onsenInRange !== springAudible) {
      this.onsenInRange = springAudible;
      if (!springAudible) this.onsenWater?.pause();
      else if (this.unlocked && !this.muted && this.sceneRunning && !document.hidden) this.onsenWater?.resume(this.context);
    }

    const burning = Number.isSafeInteger(logs) && logs > 0;
    const distance = burning ? Math.hypot(person.x - fire.x, person.z - fire.z) : Infinity;
    const t = Number.isFinite(distance) ? Math.max(0, Math.min(1, (8 - distance) / 6)) : 0;
    const target = burning ? t * t * (3 - 2 * t) * (.62 + .38 * Math.min(1, (logs - 1) / 5)) : 0;
    // Distance fades naturally. An empty hearth stops immediately, including a still-loading stream.
    this.updateCrackle(target, burning ? blend : 1);
  }

  private updateCrackle(target: number, blend: number) {
    if (!this.crackle) return;
    const level = approachLevel(this.fireGain, target, blend);
    if (level !== this.fireGain) {
      this.fireGain = level;
      this.crackle.setVolume(level * this.volume / DEFAULT_FIELD_VOLUME);
    }
    const inRange = target >= .025 || (this.fireInRange && level > .004);
    if (this.fireInRange === inRange) return;
    this.fireInRange = inRange;
    if (!inRange) this.crackle.pause();
    else if (this.unlocked && !this.muted && this.sceneRunning && !document.hidden) this.crackle.resume(this.context);
  }

  /** Crossfade the pond and window recordings at the avatar's hall boundary, following visible rain. */
  updateGardenSound(inside: boolean, rain: number, dt: number) {
    if (!this.indoorRain || !this.recording || this.disposed || !Number.isFinite(rain) || !Number.isFinite(dt)) return;
    const amount = Math.max(0, Math.min(1, rain));
    const blend = 1 - Math.exp(-Math.min(.2, Math.max(0, dt)) / .45);
    const outdoor = approachLevel(this.backgroundGain, inside ? 0 : amount, blend);
    const indoor = approachLevel(this.indoorRainGain, inside ? amount : 0, blend);
    const scale = this.volume / DEFAULT_FIELD_VOLUME;
    const audible = this.unlocked && !this.muted && this.sceneRunning && !document.hidden;
    if (outdoor !== this.backgroundGain) {
      this.recording.setVolume(outdoor * scale);
      if (outdoor === 0) this.recording.pause();
      else if (this.backgroundGain === 0 && audible) this.recording.resume(this.context);
      this.backgroundGain = outdoor;
    }
    if (indoor !== this.indoorRainGain) {
      this.indoorRain.setVolume(indoor * scale);
      if (indoor === 0) this.indoorRain.pause();
      else if (this.indoorRainGain === 0 && audible) this.indoorRain.resume(this.context);
      this.indoorRainGain = indoor;
    }
  }

  setSceneRunning(running: boolean) {
    if (this.sceneRunning === running) return;
    this.sceneRunning = running;
    this.discardPast();
    if (!running) {
      this.stopVoices(); this.recording?.pause(); this.bambooDay?.pause(); this.indoorRain?.pause(); this.crackle?.pause(); this.onsenWater?.pause(); this.uyuniMusic?.pause();
      this.fireInRange = false; this.fireGain = 0; this.crackle?.setVolume(0);
      this.onsenInRange = false; this.onsenGain = 0; this.onsenWater?.setVolume(0);
    }
    else this.resumeAudio();
  }

  setMuted(muted: boolean) {
    if (this.recording) { this.setFieldVolume(muted ? 0 : this.lastAudibleVolume); return; }
    this.muted = muted;
    try { localStorage.setItem(MUTED_KEY, muted ? "1" : "0"); } catch { /* Keep the choice for this visit. */ }
    if (muted) this.stopVoices();
    else this.resumeAudio();
    this.discardPast();
  }

  setFieldVolume(percent: number) {
    if (!this.recording || this.disposed || !Number.isFinite(percent)) return;
    this.volume = Math.min(100, Math.max(0, Math.round(percent)));
    this.muted = this.volume === 0;
    try { localStorage.setItem(this.volumeKey, String(this.volume)); } catch { /* The current visit still works. */ }
    const scale = this.volume / DEFAULT_FIELD_VOLUME;
    this.recording.setVolume(scale * this.backgroundGain);
    this.bambooDay?.setVolume(scale * this.bambooDayGain);
    this.indoorRain?.setVolume(scale * this.indoorRainGain);
    this.crackle?.setVolume(scale * this.fireGain);
    this.onsenWater?.setVolume(scale * this.onsenGain);
    if (this.muted) { this.stopVoices(); this.recording.pause(); this.bambooDay?.pause(); this.indoorRain?.pause(); this.crackle?.pause(); this.onsenWater?.pause(); }
    else {
      this.lastAudibleVolume = this.volume;
      for (const gain of this.voices.values()) gain.gain.value = .48 * scale;
      this.resumeAudio();
    }
    this.discardPast();
  }

  private discardPast() {
    const now = Date.now() + this.clockOffset;
    this.cues = this.cues.filter(cue => cue.at > now);
  }

  private onVisibility = () => {
    this.discardPast();
    if (document.hidden) { this.stopVoices(); this.recording?.pause(); this.bambooDay?.pause(); this.indoorRain?.pause(); this.crackle?.pause(); this.onsenWater?.pause(); this.uyuniMusic?.pause(); }
    else this.resumeAudio();
  };

  addShow(geometry: BufferGeometry, startedAt: number, serverNow: number, seed: number, durationMs = Infinity) {
    if (this.disposed) return;
    this.clockOffset = serverNow - Date.now();
    this.cues.push(...fireworkSoundCues(geometry, this.listener, startedAt, seed)
      .filter(cue => cue.at > serverNow && cue.at < startedAt + durationMs));
    this.cues.sort((a, b) => a.at - b.at);
  }

  update(serverNow: number) {
    if (this.disposed || !this.cues.length) return;
    this.clockOffset = serverNow - Date.now();
    const audible = this.sceneRunning && !document.hidden && !this.muted && this.context?.state === "running";
    if (audible && !this.boom && !this.loading && Date.now() >= this.retryAfter) void this.loadBoom();
    while (this.cues.length && this.cues[0].at <= serverNow) {
      const cue = this.cues.shift()!;
      // Dropped frames, blocked playback and a late file download must not create a burst of old sounds.
      if (audible && serverNow - cue.at < 200) this.play(cue);
    }
  }

  private async loadBoom() {
    const context = this.context;
    if (!context) return;
    this.loading = true;
    try {
      const response = await fetch(assetUrl(BOOM_URL), { mode: "cors", credentials: "omit", signal: this.abort.signal });
      if (!response.ok) return;
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      if (!this.disposed) this.boom = buffer;
    } catch {
      // A later burst can retry a failed download or decode.
    } finally {
      this.loading = false;
      this.retryAfter = Date.now() + 5000;
    }
  }

  private play(cue: Cue) {
    const context = this.context, buffer = this.boom;
    if (!context || !buffer || this.voices.size >= 2) return;
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = buffer;
    source.playbackRate.value = cue.rate;
    gain.gain.value = 0.48 * (this.volume / DEFAULT_FIELD_VOLUME);
    source.connect(gain).connect(context.destination);
    source.onended = () => { this.voices.delete(source); source.disconnect(); gain.disconnect(); };
    this.voices.set(source, gain);
    source.start();
  }

  private stopVoices() {
    for (const [source, gain] of this.voices) {
      source.onended = null;
      source.stop();
      source.disconnect();
      gain.disconnect();
    }
    this.voices.clear();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener("pointerup", this.onGesture, true);
    window.removeEventListener("keydown", this.onGesture, true);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.abort.abort();
    this.stopVoices();
    this.recording?.dispose(); this.bambooDay?.dispose(); this.indoorRain?.dispose(); this.crackle?.dispose(); this.onsenWater?.dispose(); this.uyuniMusic?.dispose();
    this.cues.length = 0;
    this.boom = null;
    if (this.context) void this.context.close().catch(() => {});
  }
}
