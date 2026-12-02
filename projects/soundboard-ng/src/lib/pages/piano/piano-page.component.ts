import {
  ChangeDetectorRef,
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  PianoSoundService,
  NoteName,
  Pitch,
  VoiceName,
} from '../../services/piano-sound.service';
import {
  CachedSequence,
  SequenceCacheService,
} from '../../services/sequence-cache.service';
import { PianoPresetsService } from '../../services/piano-presets';
import { PianoSequencerComponent } from './lib-sequencer/piano-sequencer.component';
import { PianoRollComponent } from './lib-piano-roll/piano-roll.component';

interface PianoKey {
  pitch: Pitch;
  label: string;
  isBlack: boolean;
  /** Computer keyboard shortcut (only on the lower octave). */
  hotkey?: string;
}

interface PianoSlot {
  /** The white key of this slot (always present). */
  white: PianoKey;
  /** The black key that sits on the right edge of this white slot, if any. */
  black?: PianoKey;
}

interface KeyBinding {
  /** Physical KeyboardEvent.code so the piano geometry stays aligned on US and ES/LatAm layouts. */
  code: string;
  /** Fallback KeyboardEvent.key (lowercased) for synthetic events without a code. */
  key: string;
  /** Short keycap label shown on the on-screen piano key. */
  label: string;
  note: NoteName;
  octaveOffset: number;
  /** When two keys trigger the same overlapping note (e.g. `,` and `Q` both play C+1), only the primary shows on the keycap. */
  primary?: boolean;
}

/**
 * FL Studio-style two-bank typing-keyboard-to-piano layout:
 *
 *  Lower bank (baseOctave -> baseOctave + 1 E):
 *    White: Z X C V B N M , . /   -> C D E F G A B | C+1 D+1 E+1
 *    Black:  S D   G H J   L ;    -> C# D#  F# G# A# | C#+1 D#+1
 *
 *  Upper bank (baseOctave + 1 -> baseOctave + 2 G):
 *    White: Q W E R T Y U I O P [ ] -> C+1 D+1 E+1 F+1 G+1 A+1 B+1 | C+2 D+2 E+2 F+2 G+2
 *    Black:  2 3   5 6 7   9 0   =  -> C#+1 D#+1  F#+1 G#+1 A#+1 | C#+2 D#+2  F#+2
 */
const KEY_BINDINGS: readonly KeyBinding[] = [
  // Lower bank — white keys (bottom row)
  { code: 'KeyZ', key: 'z', label: 'Z', note: 'C', octaveOffset: 0, primary: true },
  { code: 'KeyX', key: 'x', label: 'X', note: 'D', octaveOffset: 0, primary: true },
  { code: 'KeyC', key: 'c', label: 'C', note: 'E', octaveOffset: 0, primary: true },
  { code: 'KeyV', key: 'v', label: 'V', note: 'F', octaveOffset: 0, primary: true },
  { code: 'KeyB', key: 'b', label: 'B', note: 'G', octaveOffset: 0, primary: true },
  { code: 'KeyN', key: 'n', label: 'N', note: 'A', octaveOffset: 0, primary: true },
  { code: 'KeyM', key: 'm', label: 'M', note: 'B', octaveOffset: 0, primary: true },
  { code: 'Comma', key: ',', label: ',', note: 'C', octaveOffset: 1 },
  { code: 'Period', key: '.', label: '.', note: 'D', octaveOffset: 1 },
  { code: 'Slash', key: '/', label: '/', note: 'E', octaveOffset: 1 },

  // Lower bank — black keys (home row)
  { code: 'KeyS', key: 's', label: 'S', note: 'C#', octaveOffset: 0, primary: true },
  { code: 'KeyD', key: 'd', label: 'D', note: 'D#', octaveOffset: 0, primary: true },
  { code: 'KeyG', key: 'g', label: 'G', note: 'F#', octaveOffset: 0, primary: true },
  { code: 'KeyH', key: 'h', label: 'H', note: 'G#', octaveOffset: 0, primary: true },
  { code: 'KeyJ', key: 'j', label: 'J', note: 'A#', octaveOffset: 0, primary: true },
  { code: 'KeyL', key: 'l', label: 'L', note: 'C#', octaveOffset: 1 },
  { code: 'Semicolon', key: ';', label: ';', note: 'D#', octaveOffset: 1 },

  // Upper bank — white keys (QWERTY row)
  { code: 'KeyQ', key: 'q', label: 'Q', note: 'C', octaveOffset: 1, primary: true },
  { code: 'KeyW', key: 'w', label: 'W', note: 'D', octaveOffset: 1, primary: true },
  { code: 'KeyE', key: 'e', label: 'E', note: 'E', octaveOffset: 1, primary: true },
  { code: 'KeyR', key: 'r', label: 'R', note: 'F', octaveOffset: 1, primary: true },
  { code: 'KeyT', key: 't', label: 'T', note: 'G', octaveOffset: 1, primary: true },
  { code: 'KeyY', key: 'y', label: 'Y', note: 'A', octaveOffset: 1, primary: true },
  { code: 'KeyU', key: 'u', label: 'U', note: 'B', octaveOffset: 1, primary: true },
  { code: 'KeyI', key: 'i', label: 'I', note: 'C', octaveOffset: 2, primary: true },
  { code: 'KeyO', key: 'o', label: 'O', note: 'D', octaveOffset: 2, primary: true },
  { code: 'KeyP', key: 'p', label: 'P', note: 'E', octaveOffset: 2, primary: true },
  { code: 'BracketLeft', key: '[', label: '[', note: 'F', octaveOffset: 2, primary: true },
  { code: 'BracketRight', key: ']', label: ']', note: 'G', octaveOffset: 2, primary: true },

  // Upper bank — black keys (number row)
  { code: 'Digit2', key: '2', label: '2', note: 'C#', octaveOffset: 1, primary: true },
  { code: 'Digit3', key: '3', label: '3', note: 'D#', octaveOffset: 1, primary: true },
  { code: 'Digit5', key: '5', label: '5', note: 'F#', octaveOffset: 1, primary: true },
  { code: 'Digit6', key: '6', label: '6', note: 'G#', octaveOffset: 1, primary: true },
  { code: 'Digit7', key: '7', label: '7', note: 'A#', octaveOffset: 1, primary: true },
  { code: 'Digit9', key: '9', label: '9', note: 'C#', octaveOffset: 2, primary: true },
  { code: 'Digit0', key: '0', label: '0', note: 'D#', octaveOffset: 2, primary: true },
  { code: 'Equal', key: '=', label: '=', note: 'F#', octaveOffset: 2, primary: true },
];

const BINDING_BY_CODE: Record<string, KeyBinding> = Object.fromEntries(
  KEY_BINDINGS.map((b) => [b.code, b]),
);
const BINDING_BY_KEY: Record<string, KeyBinding> = Object.fromEntries(
  KEY_BINDINGS.map((b) => [b.key, b]),
);

const WHITE_SEMITONES: NoteName[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
/** Extra white keys rendered in the top partial octave (C..G) to match the upper FL Studio bank. */
const EXTRA_TOP_WHITES: NoteName[] = ['C', 'D', 'E', 'F', 'G'];
const BLACK_AFTER: Record<NoteName, NoteName | null> = {
  C: 'C#',
  D: 'D#',
  E: null,
  F: 'F#',
  G: 'G#',
  A: 'A#',
  B: null,
  'C#': null,
  'D#': null,
  'F#': null,
  'G#': null,
  'A#': null,
};

const HOTKEY_BY_NOTE_OCTAVE: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const b of KEY_BINDINGS) {
    const id = `${b.note}|${b.octaveOffset}`;
    if (b.primary || !(id in map)) {
      map[id] = b.label;
    }
  }
  return map;
})();

@Component({
  selector: 'lib-piano-page',
  standalone: true,
  imports: [FormsModule, PianoSequencerComponent, PianoRollComponent],
  templateUrl: './piano-page.component.html',
  styleUrl: './piano-page.component.scss',
})
export class PianoPageComponent implements OnInit, OnDestroy {
  /** Number of full octaves rendered on screen (plus C..G of the next octave for the FL Studio upper bank). */
  public readonly octaveCount = 2;
  /** Lowest octave shown (C of this octave is the leftmost key). */
  public baseOctave = 4;
  public readonly minOctave = 1;
  public readonly maxOctave = 6;

  public volume = 25;
  public waveform: OscillatorType | VoiceName = 'softPad';

  /** Each white key + its (optional) right-edge black key. */
  public keySlots: PianoSlot[] = [];

  public activeKeys = new Set<string>();

  /** User-saved sequences (from localStorage). */
  public cachedSequences: CachedSequence[] = [];
  /** Working buffer for the textarea in the cache form. */
  public sequenceInputText = '';
  /** Optional name for the sequence being saved. */
  public sequenceInputName = '';
  /** Last validation error message (shown under the textarea). */
  public sequenceInputError = '';
  /** ID of the cached sequence currently playing (highlight). */
  public playingCachedId: string | null = null;

  public presetKeys: string[] = [];

  /**
   * Loop state per preset key. When true, the preset keeps re-playing until
   * the user toggles it off or stops everything.
   */
  public loopingPresets = new Set<string>();
  /**
   * Which preset is currently playing (or queued via loop). Used to illuminate
   * the active card. Only one preset plays at a time.
   */
  public playingPreset: string | null = null;

  /** Human label for each preset, derived from its key. */
  public presetLabels: Record<string, string> = {
    success: '\u00c9xito',
    gentle: 'Suave',
    flow: 'Flujo',
    alert: 'Atenci\u00f3n',
    bounce: 'Rebote',
    chime: 'Campana',
    test: 'Test 1',
    test2: 'Test 2',
  };

  @ViewChild(PianoSequencerComponent)
  private sequencer!: PianoSequencerComponent;

  public waveformOptions: (OscillatorType | VoiceName)[] = [
    // Soft / mellow first
    'glass',
    'marimba',
    'musicBox',
    'softPiano',
    'softPad',
    'sine',
    'triangle',
    'pad',
    // Character voices
    'piano',
    'bell',
    'organ',
    'pluck',
    'lead',
    'bass',
    'square',
    'sawtooth',
  ];

  /**
   * SVG path string for the waveform preview, sampled across 1 full cycle
   * (96px wide, 40px tall, centered on y=20). For composite voices we draw a
   * harmonic-spectrum bar instead of an oscillator shape, since those voices
   * are mixes of several oscillators.
   *
   * The recipe comes from `PianoSoundService` itself. It used to be a COPY
   * held here, which had already drifted: `softPad` and `pad` had lost their
   * detuned oscillator pairs and `lead` one of its two saws, so the preview
   * drew two bars where the synth plays three. A picture of the sound has to
   * be generated from the sound, or it is a picture of nothing.
   */
  public waveformPath(w: OscillatorType | VoiceName): string {
    // Composite voice -> harmonic-spectrum view (vertical bars centered).
    const recipe = this.piano.voiceRecipe(w);
    if (recipe) {
      const barCount = recipe.length;
      const gap = 2;
      const totalW = 92; // leave a small margin
      const barW = (totalW - gap * (barCount - 1)) / barCount;
      let path = '';
      recipe.forEach((h, i) => {
        const x = 2 + i * (barW + gap);
        const hPx = Math.max(2, h.gain * 16);
        const yTop = 20 - hPx;
        const yBot = 20 + hPx;
        path += `M${x.toFixed(1)} ${yBot.toFixed(1)} L${x.toFixed(1)} ${yTop.toFixed(1)} `;
      });
      return path.trim();
    }

    // Raw oscillator shape - sample one full period across 96 px.
    const samples = 48;
    const w2 = 96;
    const amp = 16;
    const pts: [number, number][] = [];
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const x = t * w2;
      const phase = t * 2 * Math.PI;
      let y = 0;
      switch (w) {
        case 'sine':
          y = Math.sin(phase);
          break;
        case 'triangle':
          y = (2 / Math.PI) * Math.asin(Math.sin(phase));
          break;
        case 'square':
          y = Math.sin(phase) >= 0 ? 1 : -1;
          break;
        case 'sawtooth':
          y = 2 * (t - Math.floor(t + 0.5));
          break;
      }
      pts.push([x, 20 - y * amp]);
    }
    return pts
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
      .join(' ');
  }

  constructor(
    private piano: PianoSoundService,
    private cdr: ChangeDetectorRef,
    private sequenceCache: SequenceCacheService,
    private presetsSvc: PianoPresetsService,
  ) {
    this.cachedSequences = this.sequenceCache.list();
  }

  ngOnInit(): void {
    this.rebuildSlots();
    this.piano.setVolume(this.volume / 100);
    this.piano.setWaveform(this.waveform);
    this.presetKeys = this.presetsSvc.keys();
  }

  /**
   * `stopEverything()` rather than `stopAll()` + `stopSequence()`: it also
   * cancels a pending loop re-trigger. Without that, navigating away from a
   * looping preset left a timer firing cycles at a destroyed component.
   */
  ngOnDestroy(): void {
    this.piano.stopEverything();
  }

  /**
   * Rebuilds the rendered keyboard based on the current baseOctave: two full
   * octaves plus C..G of the third octave so every FL Studio hotkey is visible.
   */
  public rebuildSlots(): void {
    const slots: PianoSlot[] = [];
    const appendSlot = (w: NoteName, o: number, allowBlack: boolean): void => {
      const octave = this.baseOctave + o;
      const whiteKey: PianoKey = {
        pitch: { note: w, octave },
        label: `${w}${octave}`,
        isBlack: false,
      };
      const whiteHk = HOTKEY_BY_NOTE_OCTAVE[`${w}|${o}`];
      if (whiteHk) whiteKey.hotkey = whiteHk;
      const slot: PianoSlot = { white: whiteKey };

      const blackNote = allowBlack ? BLACK_AFTER[w] : null;
      if (blackNote) {
        const blackKey: PianoKey = {
          pitch: { note: blackNote, octave },
          label: `${blackNote}${octave}`,
          isBlack: true,
        };
        const blackHk = HOTKEY_BY_NOTE_OCTAVE[`${blackNote}|${o}`];
        if (blackHk) blackKey.hotkey = blackHk;
        slot.black = blackKey;
      }
      slots.push(slot);
    };

    for (let o = 0; o < this.octaveCount; o++) {
      for (const w of WHITE_SEMITONES) {
        appendSlot(w, o, true);
      }
    }

    const topOffset = this.octaveCount;
    for (let i = 0; i < EXTRA_TOP_WHITES.length; i++) {
      const w = EXTRA_TOP_WHITES[i];
      // Skip G# on the rightmost key so no black key overhangs the right edge.
      appendSlot(w, topOffset, i < EXTRA_TOP_WHITES.length - 1);
    }

    this.keySlots = slots;
    this.activeKeys.clear();
    this.pressedKeys.clear();
  }

  public shiftOctave(delta: number): void {
    const next = this.baseOctave + delta;
    if (next < this.minOctave || next > this.maxOctave) return;
    this.baseOctave = next;
    this.rebuildSlots();
  }

  public onVolumeChange(): void {
    this.piano.setVolume(this.volume / 100);
  }

  public onWaveformChange(): void {
    this.piano.setWaveform(this.waveform);
  }

  public pressKey(key: PianoKey): void {
    const label = `${key.pitch.note}${key.pitch.octave}`;
    this.piano.playNote(key.pitch, { waveform: this.waveform });
    this.activeKeys.add(label);
  }

  public releaseKey(key: PianoKey): void {
    const label = `${key.pitch.note}${key.pitch.octave}`;
    this.activeKeys.delete(label);
    this.piano.stopNote(key.pitch);
  }

  public isActive(key: PianoKey): boolean {
    return this.activeKeys.has(`${key.pitch.note}${key.pitch.octave}`);
  }

  /**
   * Click handler on a preset card. Toggles playback:
   *  - If this preset is already playing -> stop everything.
   *  - Otherwise -> stop everything else and play this one (looping if the
   *    loop switch is on).
   */
  public playPreset(key: string): void {
    const text = this.presetsSvc.get(key);
    if (!text) return;
    if (this.playingPreset === key) {
      this.stopEverything();
      return;
    }
    this.stopEverything();
    this.playingPreset = key;
    const shouldLoop = this.loopingPresets.has(key);
    this.piano.playMidiSteps(text, {
      waveform: this.waveform,
      loop: shouldLoop,
      // Only clear the playing indicator when the pattern finishes naturally -
      // looping presets keep it on until the user stops them. `key` is
      // captured by closure so the callback knows which preset ended.
      onEnd: shouldLoop
        ? undefined
        : () => {
            if (this.playingPreset === key) {
              this.playingPreset = null;
              this.cdr.markForCheck();
            }
          },
    });
    this.cdr.markForCheck();
  }

  /**
   * Click handler on the loop switch. Toggles whether this preset should loop
   * on next play. Does NOT start/stop playback.
   */
  public togglePresetLoop(key: string): void {
    if (this.loopingPresets.has(key)) {
      this.loopingPresets.delete(key);
    } else {
      this.loopingPresets.add(key);
    }
    this.cdr.markForCheck();
  }

  public isPresetLooping(key: string): boolean {
    return this.loopingPresets.has(key);
  }

  public isPresetPlaying(key: string): boolean {
    return this.playingPreset === key;
  }

  public stopEverything(): void {
    this.piano.stopEverything();
    this.activeKeys.clear();
    this.pressedKeys.clear();
    this.playingCachedId = null;
    this.playingPreset = null;
    this.cdr.markForCheck();
  }

  // === Cached sequences (localStorage-backed) ===

  public onSequenceInputChange(): void {
    this.sequenceInputError = '';
  }

  public saveSequence(): void {
    const added = this.sequenceCache.add(
      this.sequenceInputText,
      this.sequenceInputName,
    );
    if (!added) {
      this.sequenceInputError =
        'Formato inv\u00e1lido. Us\u00e1 "step@midi:length" (ej. "0@60:2 4@64:4") o "midi:length" (ej. "60:2 64:4").';
      this.cdr.markForCheck();
      return;
    }
    this.cachedSequences = this.sequenceCache.list();
    this.sequenceInputText = '';
    this.sequenceInputName = '';
    this.sequenceInputError = '';
    this.cdr.markForCheck();
  }

  public removeSequence(id: string): void {
    this.sequenceCache.remove(id);
    if (this.playingCachedId === id) {
      this.stopEverything();
    }
    this.cachedSequences = this.sequenceCache.list();
    this.cdr.markForCheck();
  }

  /** Pre-fill the cache input with whatever is currently in the sequencer. */
  public captureFromSequencer(): void {
    if (!this.sequencer) return;
    this.sequenceInputText = this.sequencer.gridAsText();
    this.sequenceInputName = '';
    this.sequenceInputError = '';
    this.cdr.markForCheck();
  }

  /** Replace the sequencer grid with the given cached sequence (for editing). */
  public loadIntoSequencer(item: CachedSequence): void {
    if (!this.sequencer) return;
    this.sequencer.loadFromText(item.text);
    this.sequenceInputText = item.text;
    this.sequenceInputName = item.name;
    this.sequenceInputError = '';
    this.cdr.markForCheck();
  }

  public playCachedSequence(item: CachedSequence): void {
    if (this.playingCachedId === item.id) {
      this.stopEverything();
      return;
    }
    this.stopEverything();
    this.playingCachedId = item.id;
    this.piano.playMidiSteps(item.text, {
      waveform: this.waveform,
      loop: false,
      onEnd: () => {
        if (this.playingCachedId === item.id) {
          this.playingCachedId = null;
          this.cdr.markForCheck();
        }
      },
    });
    this.cdr.markForCheck();
  }

  public isCachedPlaying(id: string): boolean {
    return this.playingCachedId === id;
  }

  /** Maps currently held physical key id -> active pitch label (handles overlapping lower/upper bank keys). */
  private readonly pressedKeys = new Map<string, string>();

  /**
   * Maps a physical KeyboardEvent to a (note, octaveOffset) binding, or null.
   * Matches `event.code` first so the physical piano layout stays aligned on
   * both US QWERTY and Spanish/LatAm keyboards, falling back to `event.key`.
   */
  private eventToBinding(event: KeyboardEvent): KeyBinding | null {
    if (event.code && event.code in BINDING_BY_CODE) {
      return BINDING_BY_CODE[event.code];
    }
    const k = event.key.toLowerCase();
    return BINDING_BY_KEY[k] ?? null;
  }

  /**
   * Global keyboard listener - turns the computer keyboard into a virtual
   * piano using the FL Studio two-bank hotkey mapping.
   */
  @HostListener('window:keydown', ['$event'])
  public onKeyDown(event: KeyboardEvent): void {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) {
      return;
    }
    const k = event.key.toLowerCase();
    const target = document.activeElement as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    if (k === 'arrowleft' || k === 'arrowright') {
      event.preventDefault();
      this.shiftOctave(k === 'arrowleft' ? -1 : 1);
      this.cdr.markForCheck();
      return;
    }

    const binding = this.eventToBinding(event);
    if (!binding) return;

    event.preventDefault();
    const octave = this.baseOctave + binding.octaveOffset;
    const pitch: Pitch = { note: binding.note, octave };
    const pitchLabel = `${binding.note}${octave}`;
    this.pressedKeys.set(binding.code, pitchLabel);
    this.piano.playNote(pitch, { waveform: this.waveform });
    this.activeKeys.add(pitchLabel);
    this.cdr.markForCheck();
  }

  @HostListener('window:keyup', ['$event'])
  public onKeyUp(event: KeyboardEvent): void {
    const binding = this.eventToBinding(event);
    if (!binding) return;
    const pitchLabel = this.pressedKeys.get(binding.code);
    this.pressedKeys.delete(binding.code);

    const octave = this.baseOctave + binding.octaveOffset;
    const targetLabel = pitchLabel ?? `${binding.note}${octave}`;

    // Keep the note lit/sounding if another overlapping key (e.g. `,` + `Q`) still holds the same pitch.
    for (const heldPitch of this.pressedKeys.values()) {
      if (heldPitch === targetLabel) return;
    }

    this.activeKeys.delete(targetLabel);
    this.piano.stopNote({ note: binding.note, octave });
    this.cdr.markForCheck();
  }
}
