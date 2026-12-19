import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DuaMoment, HadithMoment } from '../types';
import { MomentFrame } from './MomentFrame';
import { useMomentVoice } from './useMomentVoice';

/**
 * A hadith or dua: the illustration and the line said in the UI language
 * (its recording); a dua then says its Arabic. The check button appears once
 * the voice is done.
 */
export function VoicedView({
  moment,
  onDone,
  size,
}: {
  moment: HadithMoment | DuaMoment;
  onDone: () => void;
  size: number;
}) {
  const { t } = useTranslation();
  const { say } = useMomentVoice();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await say({ text: t(`moments:${moment.textKey}`), voice: moment.voice });
      if (cancelled) return;
      if (moment.type === 'dua') {
        await say({ text: moment.textAr, voice: { ar: moment.voiceAr }, language: 'ar' });
        if (cancelled) return;
      }
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [moment, say, t]);

  return <MomentFrame image={moment.image} ready={ready} onDone={onDone} size={size} />;
}
