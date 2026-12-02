import { ChangeDetectorRef } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';

import { PianoPageComponent } from './piano-page.component';
import { PianoPresetsService } from '../../services/piano-presets';
import { PianoSoundService } from '../../services/piano-sound.service';
import { SequenceCacheService } from '../../services/sequence-cache.service';

function makeComponent() {
  const piano = {
    setVolume: vi.fn(),
    setWaveform: vi.fn(),
    playNote: vi.fn(),
    stopNote: vi.fn(),
    stopEverything: vi.fn(),
    voiceRecipe: vi.fn(() => null),
  } as unknown as PianoSoundService;

  const cdr = { markForCheck: vi.fn() } as unknown as ChangeDetectorRef;
  const cache = { list: vi.fn(() => []) } as unknown as SequenceCacheService;
  const presets = { keys: vi.fn(() => []) } as unknown as PianoPresetsService;

  const comp = new PianoPageComponent(piano, cdr, cache, presets);
  comp.ngOnInit();
  return { comp, piano, cdr };
}

function keyEvent(code: string, key: string): KeyboardEvent {
  return {
    code,
    key,
    repeat: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    preventDefault: vi.fn(),
  } as unknown as KeyboardEvent;
}

describe('PianoPageComponent FL Studio keyboard layout', () => {
  it('renders 19 white keys (baseOctave C..B, +1 C..B, +2 C..G) with no trailing G#', () => {
    const { comp } = makeComponent();
    expect(comp.keySlots).toHaveLength(19);
    expect(comp.keySlots[0].white.label).toBe('C4');
    expect(comp.keySlots[0].white.hotkey).toBe('Z');
    expect(comp.keySlots[0].black?.label).toBe('C#4');
    expect(comp.keySlots[0].black?.hotkey).toBe('S');

    expect(comp.keySlots[7].white.label).toBe('C5');
    expect(comp.keySlots[7].white.hotkey).toBe('Q');
    expect(comp.keySlots[7].black?.label).toBe('C#5');
    expect(comp.keySlots[7].black?.hotkey).toBe('2');

    expect(comp.keySlots[18].white.label).toBe('G6');
    expect(comp.keySlots[18].white.hotkey).toBe(']');
    expect(comp.keySlots[18].black).toBeUndefined();
  });

  it('maps lower bank white (ZXCVBNM,./) and black (SDGHJL;) keys like FL Studio', () => {
    const { comp, piano } = makeComponent();
    const cases: [string, string, string, number][] = [
      ['KeyZ', 'z', 'C', 4],
      ['KeyS', 's', 'C#', 4],
      ['KeyX', 'x', 'D', 4],
      ['KeyD', 'd', 'D#', 4],
      ['KeyC', 'c', 'E', 4],
      ['KeyV', 'v', 'F', 4],
      ['KeyG', 'g', 'F#', 4],
      ['KeyB', 'b', 'G', 4],
      ['KeyH', 'h', 'G#', 4],
      ['KeyN', 'n', 'A', 4],
      ['KeyJ', 'j', 'A#', 4],
      ['KeyM', 'm', 'B', 4],
      ['Comma', ',', 'C', 5],
      ['KeyL', 'l', 'C#', 5],
      ['Period', '.', 'D', 5],
      ['Semicolon', 'ñ', 'D#', 5], // Spanish/LatAm layout produces 'ñ' on physical Semicolon
      ['Slash', '-', 'E', 5], // Spanish/LatAm layout produces '-' on physical Slash
    ];

    for (const [code, key, note, octave] of cases) {
      comp.onKeyDown(keyEvent(code, key));
      expect(piano.playNote).toHaveBeenLastCalledWith({ note, octave }, expect.any(Object));
      expect(comp.activeKeys.has(`${note}${octave}`)).toBe(true);
      comp.onKeyUp(keyEvent(code, key));
      expect(piano.stopNote).toHaveBeenLastCalledWith({ note, octave });
      expect(comp.activeKeys.has(`${note}${octave}`)).toBe(false);
    }
  });

  it('maps upper bank white (QWERTYUIOP[]) and black (2356790=) keys like FL Studio', () => {
    const { comp, piano } = makeComponent();
    const cases: [string, string, string, number][] = [
      ['KeyQ', 'q', 'C', 5],
      ['Digit2', '2', 'C#', 5],
      ['KeyW', 'w', 'D', 5],
      ['Digit3', '3', 'D#', 5],
      ['KeyE', 'e', 'E', 5],
      ['KeyR', 'r', 'F', 5],
      ['Digit5', '5', 'F#', 5],
      ['KeyT', 't', 'G', 5],
      ['Digit6', '6', 'G#', 5],
      ['KeyY', 'y', 'A', 5],
      ['Digit7', '7', 'A#', 5],
      ['KeyU', 'u', 'B', 5],
      ['KeyI', 'i', 'C', 6],
      ['Digit9', '9', 'C#', 6],
      ['KeyO', 'o', 'D', 6],
      ['Digit0', '0', 'D#', 6],
      ['KeyP', 'p', 'E', 6],
      ['BracketLeft', '[', 'F', 6],
      ['Equal', '=', 'F#', 6],
      ['BracketRight', ']', 'G', 6],
    ];

    for (const [code, key, note, octave] of cases) {
      comp.onKeyDown(keyEvent(code, key));
      expect(piano.playNote).toHaveBeenLastCalledWith({ note, octave }, expect.any(Object));
      expect(comp.activeKeys.has(`${note}${octave}`)).toBe(true);
      comp.onKeyUp(keyEvent(code, key));
      expect(piano.stopNote).toHaveBeenLastCalledWith({ note, octave });
    }
  });

  it('keeps an overlapping note active until both lower-bank and upper-bank keys are released', () => {
    const { comp, piano } = makeComponent();
    comp.onKeyDown(keyEvent('Comma', ','));
    comp.onKeyDown(keyEvent('KeyQ', 'q'));
    expect(comp.activeKeys.has('C5')).toBe(true);

    comp.onKeyUp(keyEvent('Comma', ','));
    expect(comp.activeKeys.has('C5')).toBe(true);
    expect(piano.stopNote).not.toHaveBeenCalled();

    comp.onKeyUp(keyEvent('KeyQ', 'q'));
    expect(comp.activeKeys.has('C5')).toBe(false);
    expect(piano.stopNote).toHaveBeenCalledWith({ note: 'C', octave: 5 });
  });
});
