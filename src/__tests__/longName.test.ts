import { describe, expect, it } from 'vitest';
import type { CheckInData } from '../types';
import { generateScript, validateScriptQuality } from '../lib/scriptEngine';
import { collectSensitiveSourceTexts } from '../lib/sensitiveOverlap';

describe('nombres largos', () => {
  it.each(['Ana', 'Ana María del Valle Pérez', 'x'.repeat(50)])(
    'genera la meditación para «%s»',
    (name) => {
      const checkIn: CheckInData = {
        name,
        moment: 'pausa-laboral',
        recentSituation: '',
        perceivedState: 'acelerado',
        perceivedStateOther: '',
        intention: 'calmar-ritmo',
        experience: 'primera-vez',
        style: 'respiracion-natural',
        avoidTopics: '',
        duration: 3,
        voiceVariant: 'es-AR',
      };
      const script = generateScript(checkIn, new Set(), {
        sessionProcessing: true,
        contextSources: [],
        engine: 'local',
      });
      const { issues } = validateScriptQuality(script, {
        freeTextSources: collectSensitiveSourceTexts(checkIn, new Set()),
        checkIn,
        excluded: new Set(),
      });
      expect(issues).toEqual([]);
      expect(script.fullText).toContain(name);
    },
  );
});
