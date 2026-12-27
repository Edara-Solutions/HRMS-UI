import type { NotificationSound } from "@/shared/config";

export interface Note {
  /** Hertz. */
  readonly frequency: number;
  /** Seconds after the sound begins. */
  readonly startsAt: number;
}

/** One of the tones inside a note. */
export interface Overtone {
  /** Its frequency as a multiple of the note's. */
  readonly ratio: number;
  readonly loudness: number;
  /** The share of the recipe's fade it lasts. Higher tones fade sooner. */
  readonly fadeShare: number;
}

/** Everything that makes one sound. Times are in seconds, loudness is from 0 to 1. */
export interface SoundRecipe {
  readonly notes: readonly Note[];
  /** Follow `notes` when a notification has high importance. */
  readonly highImportanceNotes: readonly Note[];
  readonly loudness: number;
  /** How long a note takes to fade away. */
  readonly fade: number;
  /** How long a note takes to reach full loudness. */
  readonly attack: number;
  /** The tones inside each note, which give the sound its material. */
  readonly overtones: readonly Overtone[];
  /** Starts each note at this share of its frequency and slides up to it. */
  readonly slide?: { from: number; seconds: number };
}

/**
 * The sounds a person can choose from. To change one, edit its recipe. To add one, name it in
 * `NOTIFICATION_SOUNDS`, then give it a recipe here and a label in both languages.
 */
export const SOUND_LIBRARY: Record<NotificationSound, SoundRecipe> = {
  /** Two soft bells: the second starts while the first fades, like one shift relieving another. */
  handover: {
    notes: [
      { frequency: 587.33, startsAt: 0 },
      { frequency: 783.99, startsAt: 0.17 },
    ],
    highImportanceNotes: [{ frequency: 1174.66, startsAt: 0.36 }],
    loudness: 0.32,
    fade: 0.85,
    attack: 0.008,
    overtones: [
      { ratio: 1, loudness: 1, fadeShare: 1 },
      { ratio: 2, loudness: 0.28, fadeShare: 0.6 },
      { ratio: 3.01, loudness: 0.12, fadeShare: 0.35 },
      { ratio: 5.4, loudness: 0.04, fadeShare: 0.15 },
    ],
  },
  /** Three warm wooden notes with a small bounce. */
  marimba: {
    notes: [
      { frequency: 523.25, startsAt: 0 },
      { frequency: 659.25, startsAt: 0.11 },
      { frequency: 783.99, startsAt: 0.27 },
    ],
    highImportanceNotes: [{ frequency: 1046.5, startsAt: 0.4 }],
    loudness: 0.42,
    fade: 0.42,
    attack: 0.003,
    overtones: [
      { ratio: 1, loudness: 1, fadeShare: 1 },
      { ratio: 3.9, loudness: 0.16, fadeShare: 0.5 },
      { ratio: 9.2, loudness: 0.04, fadeShare: 0.33 },
    ],
  },
  /** Three tiny rising pops. */
  bubbles: {
    notes: [
      { frequency: 620, startsAt: 0 },
      { frequency: 830, startsAt: 0.085 },
      { frequency: 1100, startsAt: 0.17 },
    ],
    highImportanceNotes: [
      { frequency: 1450, startsAt: 0.255 },
      { frequency: 1900, startsAt: 0.34 },
    ],
    loudness: 0.36,
    fade: 0.13,
    attack: 0.005,
    overtones: [{ ratio: 1, loudness: 1, fadeShare: 1 }],
    slide: { from: 0.6, seconds: 0.06 },
  },
  /** A clear, high ring. The two close notes shimmer against each other. */
  glass: {
    notes: [
      { frequency: 1567.98, startsAt: 0 },
      { frequency: 1573, startsAt: 0 },
    ],
    highImportanceNotes: [
      { frequency: 1567.98, startsAt: 0.24 },
      { frequency: 1573, startsAt: 0.24 },
    ],
    loudness: 0.15,
    fade: 1.1,
    attack: 0.01,
    overtones: [
      { ratio: 1, loudness: 1, fadeShare: 1 },
      { ratio: 2.76, loudness: 0.25, fadeShare: 0.6 },
    ],
  },
};
