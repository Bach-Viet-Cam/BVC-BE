import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import AssignmentDTO from './AssignmentDTO.ts';

const sheet = {
  id: 'sheet-1',
  name: 'Bản gốc',
  visibility: 'PUBLIC' as const,
  moderation: 'NORMAL' as const,
  piece: { id: 'piece-1', title: 'Lý ngựa ô', bpm: 90, visibility: 'PUBLIC' as const, moderation: 'NORMAL' as const, deletedAt: null }
};

function buildRecord(sheetMusic: typeof sheet | null): Backend.AssignmentRecord {
  return {
    id: 'a1',
    classId: 'c1',
    minAccuracy: null,
    createdBy: null,
    status: 'PUBLISHED',
    deletedAt: null,
    publishedAt: new Date('2026-10-01T00:00:00Z'),
    closedAt: null,
    updatedAt: new Date('2026-10-02T00:00:00Z'),
    class: { id: 'c1', name: 'TRD301', cohort: 'HK1', status: 'ACTIVE', instrumentId: 'i1', ownerId: 'u1', coLecturers: [] },
    currentVersion: { id: 'v1', version: 2, title: 'Độc tấu', description: null, kind: 'SOLO', requiredBpm: null, sheetMusic }
  };
}

describe('AssignmentDTO.toOverviewAssignment', () => {
  const counts = { practiceCount: 5, submittedCount: 3, memberCount: 20 };

  it('mang theo sheet nhạc và các số đếm', () => {
    const dto = AssignmentDTO.toOverviewAssignment(buildRecord(sheet), counts);
    assert.equal(dto.sheetMusicId, 'sheet-1');
    assert.equal(dto.sheetTitle, 'Lý ngựa ô');
    assert.equal(dto.practiceCount, 5);
    assert.equal(dto.submittedCount, 3);
    assert.equal(dto.memberCount, 20);
    assert.equal(dto.title, 'Độc tấu');
    assert.equal(dto.kind, 'SOLO');
    assert.equal(dto.version, 2);
  });

  it('bài không gắn sheet nhạc có sheetMusicId và sheetTitle là null', () => {
    const dto = AssignmentDTO.toOverviewAssignment(buildRecord(null), counts);
    assert.equal(dto.sheetMusicId, null);
    assert.equal(dto.sheetTitle, null);
  });

  it('sheetTitle lấy tên sheet khi tên piece rỗng', () => {
    const emptyTitleSheet = { ...sheet, piece: { ...sheet.piece, title: '' } };
    const dto = AssignmentDTO.toOverviewAssignment(buildRecord(emptyTitleSheet), counts);
    assert.equal(dto.sheetTitle, 'Bản gốc');
  });
});

// Helper: copy the record and override top-level fields or the current version fields.
function withVersion(patch: Record<string, unknown>): Backend.AssignmentRecord {
  const base = buildRecord(sheet);
  return { ...base, currentVersion: { ...base.currentVersion!, ...patch } } as Backend.AssignmentRecord;
}

describe('AssignmentDTO.toBaseDTO', () => {
  it('ánh xạ đầy đủ các trường cơ bản của bài tập và lớp', () => {
    const dto = AssignmentDTO.toBaseDTO(buildRecord(sheet));
    assert.equal(dto.id, 'a1');
    assert.equal(dto.classId, 'c1');
    assert.equal(dto.className, 'TRD301');
    assert.equal(dto.classStatus, 'ACTIVE');
    assert.equal(dto.status, 'PUBLISHED');
    assert.equal(dto.version, 2);
    assert.equal(dto.title, 'Độc tấu');
    assert.equal(dto.description, null);
    assert.equal(dto.kind, 'SOLO');
    assert.equal(dto.updatedAt, '2026-10-02T00:00:00.000Z');
  });

  it('effectiveBpm ưu tiên requiredBpm khi có', () => {
    const dto = AssignmentDTO.toBaseDTO(withVersion({ requiredBpm: 120 }));
    assert.equal(dto.requiredBpm, 120);
    assert.equal(dto.effectiveBpm, 120);
  });

  it('effectiveBpm lấy defaultBpm của sheet khi requiredBpm là null', () => {
    const dto = AssignmentDTO.toBaseDTO(buildRecord(sheet));
    assert.equal(dto.requiredBpm, null);
    assert.equal(dto.effectiveBpm, 90);
  });

  it('effectiveBpm là null khi không có requiredBpm và không có sheet nhạc', () => {
    const dto = AssignmentDTO.toBaseDTO(buildRecord(null));
    assert.equal(dto.sheetMusic, null);
    assert.equal(dto.effectiveBpm, null);
  });

  it('requiredBpm biên dưới 1 được dùng làm effectiveBpm', () => {
    const dto = AssignmentDTO.toBaseDTO(withVersion({ requiredBpm: 1 }));
    assert.equal(dto.effectiveBpm, 1);
  });

  it('requiredBpm biên trên 300 được dùng làm effectiveBpm', () => {
    const dto = AssignmentDTO.toBaseDTO(withVersion({ requiredBpm: 300 }));
    assert.equal(dto.effectiveBpm, 300);
  });

  it('maxSubmissions undefined được chuyển thành null', () => {
    const record = { ...buildRecord(sheet) } as Backend.AssignmentRecord & { maxSubmissions?: number };
    delete record.maxSubmissions;
    const dto = AssignmentDTO.toBaseDTO(record);
    assert.equal(dto.maxSubmissions, null);
  });

  it('maxSubmissions là số thì được giữ nguyên', () => {
    const record = { ...buildRecord(sheet), maxSubmissions: 3 } as Backend.AssignmentRecord;
    const dto = AssignmentDTO.toBaseDTO(record);
    assert.equal(dto.maxSubmissions, 3);
  });

  it('publishedAt và closedAt là null khi chưa có', () => {
    const record = { ...buildRecord(sheet), publishedAt: null, closedAt: null } as unknown as Backend.AssignmentRecord;
    const dto = AssignmentDTO.toBaseDTO(record);
    assert.equal(dto.publishedAt, null);
    assert.equal(dto.closedAt, null);
  });

  it('publishedAt và closedAt được chuyển thành chuỗi ISO', () => {
    const record = { ...buildRecord(sheet), closedAt: new Date('2026-12-31T12:00:00Z') } as Backend.AssignmentRecord;
    const dto = AssignmentDTO.toBaseDTO(record);
    assert.equal(dto.publishedAt, '2026-10-01T00:00:00.000Z');
    assert.equal(dto.closedAt, '2026-12-31T12:00:00.000Z');
  });

  it('ném lỗi khi bài tập không có phiên bản hiện tại', () => {
    const record = { ...buildRecord(sheet), currentVersion: null } as unknown as Backend.AssignmentRecord;
    assert.throws(() => AssignmentDTO.toBaseDTO(record), /has no current version/);
  });
});

describe('AssignmentDTO.toSheetMusicDTO', () => {
  it('trả về null khi sheet là null', () => {
    assert.equal(AssignmentDTO.toSheetMusicDTO(null), null);
  });

  it('ánh xạ đúng các trường và isAvailable là true cho sheet công khai', () => {
    const dto = AssignmentDTO.toSheetMusicDTO(sheet);
    assert.deepEqual(dto, {
      id: 'sheet-1',
      name: 'Bản gốc',
      pieceId: 'piece-1',
      pieceTitle: 'Lý ngựa ô',
      defaultBpm: 90,
      isAvailable: true
    });
  });

  it('isAvailable là false khi sheet bị ẩn (visibility HIDDEN)', () => {
    const hidden = { ...sheet, visibility: 'HIDDEN' } as unknown as typeof sheet;
    assert.equal(AssignmentDTO.toSheetMusicDTO(hidden)?.isAvailable, false);
  });

  it('isAvailable là false khi sheet bị admin ẩn (moderation ADMIN_HIDDEN)', () => {
    const adminHidden = { ...sheet, moderation: 'ADMIN_HIDDEN' } as unknown as typeof sheet;
    assert.equal(AssignmentDTO.toSheetMusicDTO(adminHidden)?.isAvailable, false);
  });

  it('isAvailable là false khi piece đã bị xóa', () => {
    const deletedPiece = { ...sheet, piece: { ...sheet.piece, deletedAt: new Date('2026-09-01T00:00:00Z') } } as unknown as typeof sheet;
    assert.equal(AssignmentDTO.toSheetMusicDTO(deletedPiece)?.isAvailable, false);
  });

  it('isAvailable là false khi piece bị admin ẩn', () => {
    const adminHiddenPiece = { ...sheet, piece: { ...sheet.piece, moderation: 'ADMIN_HIDDEN' } } as unknown as typeof sheet;
    assert.equal(AssignmentDTO.toSheetMusicDTO(adminHiddenPiece)?.isAvailable, false);
  });
});
