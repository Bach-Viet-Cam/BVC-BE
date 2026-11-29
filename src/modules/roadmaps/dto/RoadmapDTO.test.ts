import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import RoadmapConstant from '../constant/RoadmapConstant.ts';
import RoadmapDTO from './RoadmapDTO.ts';

const instrument = { id: '6a841ea4-c0cb-4c36-bdcd-bb81bf4b42a8', name: 'Piano' };
const roadmapId = '0b5fbd4c-7c2e-4f4d-9a39-2d3c6b5c9f10';

const publicPiece = (id: string, title: string) => ({ id, title, visibility: 'PUBLIC', moderation: 'NORMAL', deletedAt: null });
const hiddenPiece = (id: string, title: string) => ({ id, title, visibility: 'PRIVATE', moderation: 'NORMAL', deletedAt: null });

const roadmapRecord = (weeks: unknown[]) =>
  ({
    id: roadmapId,
    instrument,
    version: 3,
    createdAt: new Date('2026-03-01T08:30:00.000Z'),
    weeks
  }) as unknown as Backend.RoadmapRecord;

describe('RoadmapDTO.toWeekDTOs', () => {
  it('ánh xạ đúng weekNumber, title, content và bài luyện ngón', () => {
    const roadmap = roadmapRecord([
      {
        weekNumber: 1,
        title: 'Tuần một',
        content: 'Nội dung một',
        exercises: [{ piece: publicPiece('p1', 'Hanon 1') }]
      }
    ]);
    assert.deepEqual(RoadmapDTO.toWeekDTOs(roadmap), [
      {
        weekNumber: 1,
        title: 'Tuần một',
        content: 'Nội dung một',
        exercises: [{ pieceId: 'p1', title: 'Hanon 1', isAvailable: true }]
      }
    ]);
  });

  it('giữ nguyên thứ tự bài luyện ngón trong tuần', () => {
    const roadmap = roadmapRecord([
      {
        weekNumber: 1,
        title: 'T',
        content: 'C',
        exercises: [{ piece: publicPiece('p3', 'C') }, { piece: publicPiece('p1', 'A') }, { piece: publicPiece('p2', 'B') }]
      }
    ]);
    const [week] = RoadmapDTO.toWeekDTOs(roadmap);
    assert.deepEqual(
      week.exercises.map((exercise) => exercise.pieceId),
      ['p3', 'p1', 'p2']
    );
  });

  it('đánh dấu isAvailable = false cho bài không công khai', () => {
    const roadmap = roadmapRecord([
      {
        weekNumber: 1,
        title: 'T',
        content: 'C',
        exercises: [{ piece: hiddenPiece('p1', 'Ẩn') }, { piece: publicPiece('p2', 'Hiện') }]
      }
    ]);
    const [week] = RoadmapDTO.toWeekDTOs(roadmap);
    assert.equal(week.exercises[0].isAvailable, false);
    assert.equal(week.exercises[1].isAvailable, true);
  });

  it('đánh dấu isAvailable = false cho bài đã xóa mềm', () => {
    const deleted = { ...publicPiece('p1', 'Đã xóa'), deletedAt: new Date('2026-01-01T00:00:00.000Z') };
    const roadmap = roadmapRecord([{ weekNumber: 1, title: 'T', content: 'C', exercises: [{ piece: deleted }] }]);
    assert.equal(RoadmapDTO.toWeekDTOs(roadmap)[0].exercises[0].isAvailable, false);
  });

  it('xử lý tuần không có bài luyện ngón', () => {
    const roadmap = roadmapRecord([{ weekNumber: 2, title: 'T', content: 'C', exercises: [] }]);
    assert.deepEqual(RoadmapDTO.toWeekDTOs(roadmap), [{ weekNumber: 2, title: 'T', content: 'C', exercises: [] }]);
  });

  it('trả về mảng rỗng khi không có tuần nào', () => {
    assert.deepEqual(RoadmapDTO.toWeekDTOs(roadmapRecord([])), []);
  });
});

describe('RoadmapDTO.toVersionDTO', () => {
  const roadmap = roadmapRecord([{ weekNumber: 1, title: 'T', content: 'C', exercises: [] }]);

  it('trả về id, instrument và version của lộ trình', () => {
    const dto = RoadmapDTO.toVersionDTO(roadmap);
    assert.equal(dto.id, roadmapId);
    assert.deepEqual(dto.instrument, instrument);
    assert.equal(dto.version, 3);
  });

  it('createdAt là chuỗi ISO', () => {
    assert.equal(RoadmapDTO.toVersionDTO(roadmap).createdAt, '2026-03-01T08:30:00.000Z');
  });

  it('isTemplate luôn là false', () => {
    assert.equal(RoadmapDTO.toVersionDTO(roadmap).isTemplate, false);
  });

  it('weeks được ánh xạ qua toWeekDTOs', () => {
    assert.deepEqual(RoadmapDTO.toVersionDTO(roadmap).weeks, RoadmapDTO.toWeekDTOs(roadmap));
  });
});

describe('RoadmapDTO.toTemplateDTO', () => {
  const dto = RoadmapDTO.toTemplateDTO(instrument);

  it('id, version và createdAt là null, isTemplate là true', () => {
    assert.equal(dto.id, null);
    assert.equal(dto.version, null);
    assert.equal(dto.createdAt, null);
    assert.equal(dto.isTemplate, true);
  });

  it('giữ nguyên thông tin nhạc cụ', () => {
    assert.deepEqual(dto.instrument, instrument);
  });

  it('có đúng 6 tuần được đánh số từ 1 đến 6', () => {
    assert.equal(dto.weeks.length, RoadmapConstant.limits.WEEK_COUNT);
    assert.deepEqual(
      dto.weeks.map((week) => week.weekNumber),
      [1, 2, 3, 4, 5, 6]
    );
  });

  it('tiêu đề lấy từ standardFrameworkTitles, nội dung rỗng, không có bài luyện ngón', () => {
    assert.deepEqual(
      dto.weeks.map((week) => week.title),
      [...RoadmapConstant.standardFrameworkTitles]
    );
    for (const week of dto.weeks) {
      assert.equal(week.content, '');
      assert.deepEqual(week.exercises, []);
    }
  });
});

describe('RoadmapDTO.toListItemDTO', () => {
  it('latestVersion là null khi nhạc cụ chưa có lộ trình', () => {
    assert.deepEqual(RoadmapDTO.toListItemDTO({ id: instrument.id, name: instrument.name, roadmaps: [] }), {
      instrument: { id: instrument.id, name: instrument.name },
      latestVersion: null
    });
  });

  it('dùng phần tử đầu tiên của roadmaps làm phiên bản mới nhất', () => {
    const dto = RoadmapDTO.toListItemDTO({
      id: instrument.id,
      name: instrument.name,
      roadmaps: [
        { version: 5, createdAt: new Date('2026-05-01T00:00:00.000Z') },
        { version: 4, createdAt: new Date('2026-04-01T00:00:00.000Z') }
      ]
    });
    assert.deepEqual(dto.latestVersion, { version: 5, createdAt: '2026-05-01T00:00:00.000Z' });
  });

  it('createdAt của phiên bản mới nhất là chuỗi ISO', () => {
    const dto = RoadmapDTO.toListItemDTO({
      id: instrument.id,
      name: instrument.name,
      roadmaps: [{ version: 1, createdAt: new Date('2026-02-02T10:00:00.000Z') }]
    });
    assert.equal(typeof dto.latestVersion?.createdAt, 'string');
    assert.equal(dto.latestVersion?.createdAt, '2026-02-02T10:00:00.000Z');
  });
});
