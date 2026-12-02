import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExpectedNotesBuilderService from './ExpectedNotesBuilderService.ts';

// 1 frame = 0.02 s: MIN_NOTE_SEC 0.08 = 4 frames, MERGE_GAP_SEC 0.06 = 3 frames
const A4 = 440;
const B4 = 493.88;
const repeat = (hz: number | null, count: number): (number | null)[] => Array.from({ length: count }, () => hz);
const file = (f0Hz: (number | null)[]) => ({ schemaVersion: 1, pitch: { sampleRate: 50, hopLength: 1, f0Hz } });

test('Gộp các khung cùng nốt thành một nốt, khoảng lặng tách hai nốt', () => {
  const notes = ExpectedNotesBuilderService.build(ExpectedNotesBuilderService.parse(file([
    ...repeat(A4, 10), ...repeat(null, 10), ...repeat(B4, 10)
  ])));
  assert.deepEqual(notes, [{ midi: 69, start: 0, dur: 0.2 }, { midi: 71, start: 0.4, dur: 0.2 }]);
});

test('Khung lạc nốt đơn lẻ bị lọc bởi trung vị, không tạo nốt mới', () => {
  const notes = ExpectedNotesBuilderService.build(ExpectedNotesBuilderService.parse(file([
    ...repeat(A4, 6), B4, ...repeat(A4, 6)
  ])));
  assert.deepEqual(notes.map((note) => note.midi), [69]);
});

test('Nốt quá ngắn bị bỏ, cùng nốt cách nhau khoảng ngắn được nối lại', () => {
  const notes = ExpectedNotesBuilderService.build(ExpectedNotesBuilderService.parse(file([
    ...repeat(A4, 10), ...repeat(B4, 3), ...repeat(A4, 10)
  ])));
  assert.equal(notes.length, 1);
  assert.equal(notes[0].midi, 69);
  assert.equal(notes[0].dur, 0.46);
});

test('File sai định dạng báo lỗi', () => {
  assert.throws(() => ExpectedNotesBuilderService.parse({ pitch: { sampleRate: 1 } }));
});
