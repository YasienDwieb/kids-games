import { useCallback, useEffect, useRef } from 'react';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { releasePlayer } from '@/sdk/audio/releasePlayer';
import { currentLanguage, type LanguageCode } from '@/sdk/i18n';
import { stopSpeech, useSpeech } from '@/sdk/speech/useSpeech';
import type { Voice } from '../types';

/** Rough time to say `text` with the device voice, so the check button waits for it. */
export function speakingMs(text: string): number {
  return Math.max(1500, text.length * 80);
}

/** One line a moment says: its text and, per language, its uploaded recording. */
export type MomentLine = { text: string; voice?: Voice; language?: LanguageCode };

/**
 * Says moment lines one at a time. A line plays its uploaded recording; only a
 * draft in a dev build lacks one, and then gets the device voice (signed-off
 * moments never ship without recordings, see `momentsFromJson`). `say` resolves
 * when the line is over, or at once when stopped or unmounted, so a dead player
 * never traps the child.
 */
export function useMomentVoice() {
  const { speak } = useSpeech();
  const live = useRef(new Set<() => void>());

  const stop = useCallback(() => {
    [...live.current].forEach((end) => end());
  }, []);
  useEffect(() => stop, [stop]);

  const say = useCallback(
    (line: MomentLine) =>
      new Promise<void>((resolve) => {
        stop();
        const language = line.language ?? currentLanguage();
        const clip = line.voice?.[language];
        let over = false;
        let player: AudioPlayer | null = null;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const end = () => {
          if (over) return;
          over = true;
          live.current.delete(end);
          if (timer) clearTimeout(timer);
          if (player) releasePlayer(player);
          resolve();
        };
        live.current.add(end);

        if (clip == null) {
          void speak(line.text, { language });
          timer = setTimeout(end, speakingMs(line.text));
          return;
        }
        stopSpeech();
        try {
          player = createAudioPlayer(clip);
          player.addListener('playbackStatusUpdate', (s) => {
            if (s.didJustFinish || s.error) end();
          });
          player.play();
        } catch {
          end();
        }
      }),
    [speak, stop],
  );

  return { say, stop };
}
