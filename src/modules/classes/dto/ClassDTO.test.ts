import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import ClassDTO from './ClassDTO.ts';

const lecturer = (id: string) => ({ id, username: `GV ${id}`, email: `${id}@bvc.test` });

function buildClass(overrides: Partial<Backend.ClassRecord> = {}): Backend.ClassRecord {
  return {
    id: 'c1',
    name: 'TRD301',
    cohort: 'K20',
    description: 'Mô tả',
    instrumentId: 'i1',
    ownerId: 'u1',
    startDate: new Date('2026-09-01T00:00:00Z'),
    endDate: new Date('2026-12-31T00:00:00Z'),
    status: 'ACTIVE',
    endedAt: null,
    roadmapId: null,
    createdAt: new Date('2026-08-01T00:00:00Z'),
    instrument: { id: 'i1', name: 'Đàn tranh' },
    owner: lecturer('u1'),
    coLecturers: [
      { lecturerId: 'u2', lecturer: lecturer('u2') },
      { lecturerId: 'u3', lecturer: lecturer('u3') }
    ],
    _count: { members: 4 },
    ...overrides
  };
}

function buildAssignment(id: string, kind: Backend.AssignmentKind, status: Backend.AssignmentStatus = 'PUBLISHED'): Backend.AssignmentRecord {
  return {
    id,
    classId: 'c1',
    minAccuracy: null,
    createdBy: null,
    status,
    deletedAt: null,
    publishedAt: null,
    closedAt: null,
    updatedAt: new Date('2026-10-02T00:00:00Z'),
    class: { id: 'c1', name: 'TRD301', cohort: 'K20', status: 'ACTIVE', instrumentId: 'i1', ownerId: 'u1', coLecturers: [] },
    currentVersion: { id: `v-${id}`, version: 1, title: `Bài ${id}`, description: null, kind, requiredBpm: 80, sheetMusic: null }
  };
}

describe('ClassDTO.toCopySourceDTO', () => {
  it('chủ lớp xem: coLecturers là các giảng viên cùng dạy', () => {
    const dto = ClassDTO.toCopySourceDTO(buildClass(), [], 'u1');
    assert.deepEqual(dto.coLecturers.map((item) => item.id), ['u2', 'u3']);
    assert.deepEqual(dto.coLecturers[0], { id: 'u2', fullName: 'GV u2', email: 'u2@bvc.test' });
  });

  it('giảng viên cùng dạy xem: coLecturers gồm chủ lớp và người còn lại', () => {
    const dto = ClassDTO.toCopySourceDTO(buildClass(), [], 'u2');
    assert.deepEqual(dto.coLecturers.map((item) => item.id), ['u1', 'u3']);
  });

  it('sắp bài SOLO, ENSEMBLE rồi các bài còn lại theo createdAt', () => {
    const assignments = [buildAssignment('a1', 'OTHER'), buildAssignment('a2', 'ENSEMBLE'), buildAssignment('a3', 'SOLO'), buildAssignment('a4', 'BONUS')];
    const dto = ClassDTO.toCopySourceDTO(buildClass(), assignments, 'u1');
    assert.deepEqual(dto.assignments.map((item) => item.kind), ['SOLO', 'ENSEMBLE', 'OTHER', 'BONUS']);
  });

  it('giữ trạng thái CLOSED và nội dung từ version hiện tại', () => {
    const dto = ClassDTO.toCopySourceDTO(buildClass(), [buildAssignment('a1', 'SOLO', 'CLOSED')], 'u1');
    assert.equal(dto.assignments[0]?.status, 'CLOSED');
    assert.equal(dto.assignments[0]?.title, 'Bài a1');
    assert.equal(dto.assignments[0]?.requiredBpm, 80);
    assert.equal(dto.assignments[0]?.sheetMusic, null);
    assert.deepEqual(dto.instrument, { id: 'i1', name: 'Đàn tranh' });
  });
});

describe('ClassDTO.toClassSummaryDTO', () => {
  it('ánh xạ đầy đủ trường, ngày dạng yyyy-MM-dd, memberCount và isPrimaryLecturer', () => {
    const dto = ClassDTO.toClassSummaryDTO(buildClass(), 'u1');
    assert.deepEqual(dto, {
      id: 'c1', name: 'TRD301', cohort: 'K20', status: 'ACTIVE', instrument: { id: 'i1', name: 'Đàn tranh' },
      startDate: '2026-09-01', endDate: '2026-12-31', memberCount: 4, isPrimaryLecturer: true
    });
  });

  it('isPrimaryLecturer = false cho giảng viên cùng dạy và cho người không liên quan', () => {
    assert.equal(ClassDTO.toClassSummaryDTO(buildClass(), 'u2').isPrimaryLecturer, false);
    assert.equal(ClassDTO.toClassSummaryDTO(buildClass(), '').isPrimaryLecturer, false);
  });

  it('biên: lớp chưa có thành viên cho memberCount = 0', () => {
    assert.equal(ClassDTO.toClassSummaryDTO(buildClass({ _count: { members: 0 } }), 'u1').memberCount, 0);
  });
});

describe('ClassDTO.toClassDetailDTO', () => {
  const at = (iso: string) => new Date(iso);

  it('hasStarted theo giờ Việt Nam: 23:59:59 ngày 31/08 chưa bắt đầu, 00:00:00 ngày 01/09 đã bắt đầu', () => {
    assert.equal(ClassDTO.toClassDetailDTO(buildClass(), 'u1', at('2026-08-31T16:59:59.000Z')).hasStarted, false);
    assert.equal(ClassDTO.toClassDetailDTO(buildClass(), 'u1', at('2026-08-31T17:00:00.000Z')).hasStarted, true);
  });

  it('hasStarted: trước nhiều ngày = false, sau nhiều ngày = true', () => {
    assert.equal(ClassDTO.toClassDetailDTO(buildClass(), 'u1', at('2026-01-01T00:00:00.000Z')).hasStarted, false);
    assert.equal(ClassDTO.toClassDetailDTO(buildClass(), 'u1', at('2027-01-01T00:00:00.000Z')).hasStarted, true);
  });

  it('isReadOnly và endedAt: lớp đang hoạt động là false / null, lớp kết thúc là true / ISO', () => {
    const active = ClassDTO.toClassDetailDTO(buildClass(), 'u1');
    assert.equal(active.isReadOnly, false);
    assert.equal(active.endedAt, null);
    const ended = ClassDTO.toClassDetailDTO(buildClass({ status: 'ENDED', endedAt: new Date('2026-10-10T05:00:00Z') }), 'u1');
    assert.equal(ended.isReadOnly, true);
    assert.equal(ended.endedAt, '2026-10-10T05:00:00.000Z');
  });

  it('description null được giữ nguyên; owner và coLecturers được ánh xạ', () => {
    const dto = ClassDTO.toClassDetailDTO(buildClass({ description: null, coLecturers: [] }), 'u1');
    assert.equal(dto.description, null);
    assert.deepEqual(dto.owner, { id: 'u1', fullName: 'GV u1', email: 'u1@bvc.test' });
    assert.deepEqual(dto.coLecturers, []);
  });
});

describe('ClassDTO.toCopySourceDTO (biên)', () => {
  it('biên: lớp không có bài tập trả mảng rỗng', () => {
    assert.deepEqual(ClassDTO.toCopySourceDTO(buildClass(), [], 'u1').assignments, []);
  });

  it('biên: lớp không có giảng viên cùng dạy và người xem là chủ lớp trả mảng rỗng', () => {
    assert.deepEqual(ClassDTO.toCopySourceDTO(buildClass({ coLecturers: [] }), [], 'u1').coLecturers, []);
  });

  it('ném lỗi khi bài tập không có phiên bản hiện tại', () => {
    const broken = { ...buildAssignment('a1', 'SOLO'), currentVersion: null } as unknown as Backend.AssignmentRecord;
    assert.throws(() => ClassDTO.toCopySourceDTO(buildClass(), [broken], 'u1'), /has no current version/);
  });

  it('maxSubmissions thiếu được chuẩn hóa thành null; giữ nguyên số khi có', () => {
    const withLimit = { ...buildAssignment('a1', 'SOLO'), maxSubmissions: 3 } as unknown as Backend.AssignmentRecord;
    const dto = ClassDTO.toCopySourceDTO(buildClass(), [buildAssignment('a2', 'OTHER'), withLimit], 'u1');
    assert.deepEqual(dto.assignments.map((item) => item.maxSubmissions), [3, null]);
  });
});

describe('ClassDTO.toMemberDTO', () => {
  const member = (overrides: Partial<Backend.MemberRecord['user']> = {}): Backend.MemberRecord => ({
    id: 'm1', joinedAt: new Date('2026-09-02T03:00:00Z'),
    user: { id: 's1', username: 'Nguyễn Văn A', email: 'a@fpt.edu.vn', studentCode: 'SE1', status: 'ACTIVE', ...overrides }
  });

  it('ánh xạ đầy đủ và joinedAt dạng ISO', () => {
    assert.deepEqual(ClassDTO.toMemberDTO(member()), {
      studentId: 's1', fullName: 'Nguyễn Văn A', studentCode: 'SE1', email: 'a@fpt.edu.vn', accountStatus: 'ACTIVE', joinedAt: '2026-09-02T03:00:00.000Z'
    });
  });

  it('biên: studentCode null và tài khoản PENDING được giữ nguyên', () => {
    const dto = ClassDTO.toMemberDTO(member({ studentCode: null, status: 'PENDING' }));
    assert.equal(dto.studentCode, null);
    assert.equal(dto.accountStatus, 'PENDING');
  });
});

describe('ClassDTO.toImportPreviewDTO', () => {
  const row = (rowNumber: number, isValid: boolean): Backend.ValidatedStudentRow => ({
    rowNumber, studentCode: `SE${rowNumber}`, fullName: 'A', email: `a${rowNumber}@b.c`, isValid, reason: isValid ? null : 'lỗi', reasonField: isValid ? null : 'email', existingUserId: 'x'
  });
  const log = { id: 'log1', fileName: 'ds.xlsx', status: 'PREVIEW' as Backend.ImportLogStatus };

  it('đếm dòng hợp lệ / lỗi và không lộ existingUserId, reasonField', () => {
    const dto = ClassDTO.toImportPreviewDTO(log, [row(2, true), row(3, false), row(4, true)]);
    assert.deepEqual([dto.totalRows, dto.validRows, dto.errorRows], [3, 2, 1]);
    assert.deepEqual(Object.keys(dto.rows[0]).sort(), ['email', 'fullName', 'isValid', 'reason', 'rowNumber', 'studentCode']);
  });

  it('biên: 0 dòng', () => {
    const dto = ClassDTO.toImportPreviewDTO(log, []);
    assert.deepEqual([dto.totalRows, dto.validRows, dto.errorRows, dto.rows.length], [0, 0, 0, 0]);
  });

  it('biên: toàn bộ dòng hợp lệ và toàn bộ dòng lỗi', () => {
    const allValid = ClassDTO.toImportPreviewDTO(log, [row(2, true), row(3, true)]);
    assert.deepEqual([allValid.validRows, allValid.errorRows], [2, 0]);
    const allInvalid = ClassDTO.toImportPreviewDTO(log, [row(2, false), row(3, false)]);
    assert.deepEqual([allInvalid.validRows, allInvalid.errorRows], [0, 2]);
  });
});
