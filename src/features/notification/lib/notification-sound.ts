import type { NotificationSound } from "@/shared/config";

import type { NotificationImportance } from "../model/notification-catalog";
import { type Note, SOUND_LIBRARY, type SoundRecipe } from "../model/sound-library";

const VOLUME = 0.36;
/** An exponential fade cannot reach zero. */
const SILENCE = 0.0001;

/** Browsers keep a page silent until someone has pressed something on it. */
export function canPlaySound() {
  // Missing in older browsers, which then stay silent.
  const activation: UserActivation | undefined = navigator.userActivation;
  return activation?.hasBeenActive ?? false;
}

/** Plays a sound once, or not at all: a blocked sound never waits to play late. */
export function playNotificationSound(
  sound: NotificationSound,
  importance: NotificationImportance = "normal",
) {
  if (!canPlaySound()) return;

  const recipe = SOUND_LIBRARY[sound];
  const notes =
    importance === "high" ? [...recipe.notes, ...recipe.highImportanceNotes] : recipe.notes;
  const context = new AudioContext();
  const output = context.createGain();
  output.gain.value = VOLUME;
  output.connect(context.destination);

  for (const note of notes) playNote(context, output, recipe, note);

  const seconds = Math.max(...notes.map((note) => note.startsAt)) + recipe.fade;
  setTimeout(() => void context.close(), (seconds + 0.5) * 1000);
}

function playNote(context: AudioContext, output: AudioNode, recipe: SoundRecipe, note: Note) {
  const startsAt = context.currentTime + note.startsAt;

  for (const overtone of recipe.overtones) {
    const frequency = note.frequency * overtone.ratio;
    const endsAt = startsAt + recipe.fade * overtone.fadeShare;
    const tone = context.createOscillator();
    const envelope = context.createGain();

    tone.frequency.value = frequency;
    if (recipe.slide) {
      tone.frequency.setValueAtTime(frequency * recipe.slide.from, startsAt);
      tone.frequency.exponentialRampToValueAtTime(frequency, startsAt + recipe.slide.seconds);
    }

    envelope.gain.setValueAtTime(0, startsAt);
    envelope.gain.linearRampToValueAtTime(
      recipe.loudness * overtone.loudness,
      startsAt + recipe.attack,
    );
    envelope.gain.exponentialRampToValueAtTime(SILENCE, endsAt);

    tone.connect(envelope).connect(output);
    tone.start(startsAt);
    tone.stop(endsAt);
  }
}
