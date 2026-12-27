import { afterEach, describe, expect, it } from "bun:test";

import { NOTIFICATION_SOUNDS } from "@/shared/config";

import { installAudio } from "../../../test/audio-mock";
import { playNotificationSound } from "./notification-sound";

let audio: ReturnType<typeof installAudio> | undefined;

afterEach(() => audio?.remove());

describe("playNotificationSound", () => {
  /**
   * @given Nobody has pressed anything on the page yet.
   * @when A sound is asked for.
   * @then Nothing plays, and nothing waits to play late.
   */
  it("stays silent until someone has pressed something on the page", () => {
    audio = installAudio({ pressed: false });

    playNotificationSound("handover");

    expect(audio.plays()).toBe(0);
  });

  /**
   * @given A page that may play sound.
   * @when A sound plays with normal and then with high importance.
   * @then The high one has more notes.
   */
  it.each(NOTIFICATION_SOUNDS)("adds to %s when importance is high", (sound) => {
    audio = installAudio();

    playNotificationSound(sound);
    const normalTones = audio.startedTones.length;
    playNotificationSound(sound, "high");

    expect(normalTones).toBeGreaterThan(0);
    expect(audio.startedTones.length - normalTones).toBeGreaterThan(normalTones);
  });
});
