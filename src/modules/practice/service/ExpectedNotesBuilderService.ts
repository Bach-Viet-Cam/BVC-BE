import { z } from 'zod';
import PracticeConstant from '../constant/PracticeConstant.ts';

const { MEDIAN_FRAMES, MIN_NOTE_SEC, MERGE_GAP_SEC } = PracticeConstant.expectedNotes;

const templateFileSchema = z.looseObject({
  pitch: z.looseObject({
    sampleRate: z.number().positive(),
    hopLength: z.number().positive(),
    f0Hz: z.array(z.number().positive().nullable()).min(1)
  })
});

interface NoteRun {
  midi: number;
  startFrame: number;
  endFrame: number; // exclusive
}

// Turns the reference recording's f0 (Rhythm template analysis) into the note list the record screens check
// the student's live pitch against
export default class ExpectedNotesBuilderService {
  static parse(raw: unknown): Practice.TemplatePitch {
    const parsed = templateFileSchema.safeParse(raw);
    if (!parsed.success) throw new Error('File phân tích bản mẫu sai định dạng.');
    const { sampleRate, hopLength, f0Hz } = parsed.data.pitch;
    return { sampleRate, hopLength, f0Hz };
  }

  static build(pitch: Practice.TemplatePitch): Practice.ExpectedNoteDTO[] {
    const frameSec = pitch.hopLength / pitch.sampleRate;
    const midiFrames = ExpectedNotesBuilderService.smooth(pitch.f0Hz.map(ExpectedNotesBuilderService.toMidi));
    const minFrames = Math.max(1, Math.round(MIN_NOTE_SEC / frameSec));
    const maxGapFrames = Math.max(0, Math.floor(MERGE_GAP_SEC / frameSec));
    const runs = ExpectedNotesBuilderService.mergeRuns(
      ExpectedNotesBuilderService.toRuns(midiFrames).filter((run) => run.endFrame - run.startFrame >= minFrames),
      maxGapFrames
    );
    return runs.map((run) => ({
      midi: run.midi,
      start: ExpectedNotesBuilderService.round(run.startFrame * frameSec),
      dur: ExpectedNotesBuilderService.round((run.endFrame - run.startFrame) * frameSec)
    }));
  }

  static toMidi(hz: number | null): number | null {
    return hz === null ? null : Math.round(69 + 12 * Math.log2(hz / 440));
  }

  // Sliding median over MEDIAN_FRAMES frames; silent when most of the window is silent
  static smooth(frames: (number | null)[]): (number | null)[] {
    const half = Math.floor(MEDIAN_FRAMES / 2);
    return frames.map((_, index) => {
      const window = frames.slice(Math.max(0, index - half), index + half + 1);
      const voiced = window.filter((midi): midi is number => midi !== null).sort((first, second) => first - second);
      if (voiced.length * 2 <= window.length) return null;
      return voiced[Math.floor(voiced.length / 2)];
    });
  }

  static toRuns(frames: (number | null)[]): NoteRun[] {
    const runs: NoteRun[] = [];
    frames.forEach((midi, index) => {
      const last = runs.at(-1);
      if (midi === null) return;
      if (last && last.midi === midi && last.endFrame === index) {
        last.endFrame = index + 1;
        return;
      }
      runs.push({ midi, startFrame: index, endFrame: index + 1 });
    });
    return runs;
  }

  static mergeRuns(runs: NoteRun[], maxGapFrames: number): NoteRun[] {
    const merged: NoteRun[] = [];
    runs.forEach((run) => {
      const last = merged.at(-1);
      if (last && last.midi === run.midi && run.startFrame - last.endFrame <= maxGapFrames) {
        last.endFrame = run.endFrame;
        return;
      }
      merged.push({ ...run });
    });
    return merged;
  }

  private static round(seconds: number): number {
    return Math.round(seconds * 1000) / 1000;
  }
}
