import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import AssignmentDTO from './AssignmentDTO.ts';

const extra = { status: 'SUBMITTED' as const, usedSubmissions: 1, minAccuracy: 80 };

function buildRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'a1',
    classId: 'c1',
    title: 'Bài 1',
    type: 'PRACTICE',
    description: 'Luyện tập nhịp',
    weekNo: 3,
    deadline: new Date('2026-11-30T17:00:00Z'),
    targetBpm: 100,
    minAccuracy: 80,
    maxSubmissions: 3,
    isPublished: true,
    bonusPoints: 5,
    class: { id: 'c1', name: 'TRD301' },
    submissions: [],
    currentVersion: { kind: 'SOLO' },
    ...overrides
  } as unknown as Parameters<typeof AssignmentDTO.toListItem>[0];
}

function buildPiece(bpm: number) {
  return { id: 'p1', title: 'Lý ngựa ô', bpm, visibility: 'PUBLIC', moderation: 'NORMAL', deletedAt: null, sheetMusic: [{ instrumentId: 'i1' }] };
}

function buildDetailRow(overrides: Record<string, unknown> = {}) {
  return {
    ...buildRow(),
    sheetMusic: { id: 's1', piece: buildPiece(90) },
    rubric: { criteria: [{ name: 'Nhịp', weight: 40 }, { name: 'Cao độ', weight: 60 }] },
    submissions: [],
    ...overrides
  } as unknown as Parameters<typeof AssignmentDTO.toDetail>[0];
}

function buildSubmission(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sub-1',
    status: 'COMPLETED',
    accuracy: 88,
    createdAt: new Date('2026-11-10T08:00:00Z'),
    comment: null,
    ...overrides
  } as unknown as Parameters<typeof AssignmentDTO.toSubmissionItem>[0];
}

describe('AssignmentDTO (classes).toListItem', () => {
  it('ánh xạ đúng các trường của bài tập trong danh sách', () => {
    const dto = AssignmentDTO.toListItem(buildRow(), extra);
    assert.equal(dto.id, 'a1');
    assert.equal(dto.classId, 'c1');
    assert.equal(dto.title, 'Bài 1');
    assert.equal(dto.className, 'TRD301');
    assert.equal(dto.type, 'PRACTICE');
    assert.equal(dto.kind, 'SOLO');
    assert.equal(dto.status, 'SUBMITTED');
    assert.equal(dto.usedSubmissions, 1);
    assert.equal(dto.minAccuracy, 80);
    assert.equal(dto.bonusPoints, 5);
    assert.equal(dto.maxSubmissions, 3);
  });

  it('kind là null khi bài tập không có phiên bản hiện tại', () => {
    const dto = AssignmentDTO.toListItem(buildRow({ currentVersion: null }), extra);
    assert.equal(dto.kind, null);
  });

  it('deadline được chuyển thành chuỗi ISO', () => {
    const dto = AssignmentDTO.toListItem(buildRow(), extra);
    assert.equal(dto.deadline, '2026-11-30T17:00:00.000Z');
  });

  it('maxSubmissions là null được giữ nguyên là null', () => {
    const dto = AssignmentDTO.toListItem(buildRow({ maxSubmissions: null }), extra);
    assert.equal(dto.maxSubmissions, null);
  });

  it('bonusPoints là null được giữ nguyên là null', () => {
    const dto = AssignmentDTO.toListItem(buildRow({ bonusPoints: null }), extra);
    assert.equal(dto.bonusPoints, null);
  });

  it('minAccuracy lấy từ tham số extra thay vì từ bản ghi', () => {
    const dto = AssignmentDTO.toListItem(buildRow({ minAccuracy: 80 }), { ...extra, minAccuracy: 70 });
    assert.equal(dto.minAccuracy, 70);
  });
});

describe('AssignmentDTO (classes).toDetail', () => {
  const listItemOf = (row: ReturnType<typeof buildDetailRow>) => AssignmentDTO.toListItem(row as never, extra);
  const detailExtra = { canSubmit: true, hasEnsembleTracks: false };

  it('giữ nguyên các trường của danh sách và bổ sung thông tin chi tiết', () => {
    const row = buildDetailRow();
    const dto = AssignmentDTO.toDetail(row, listItemOf(row), detailExtra);
    assert.equal(dto.id, 'a1');
    assert.equal(dto.status, 'SUBMITTED');
    assert.equal(dto.description, 'Luyện tập nhịp');
    assert.equal(dto.weekNo, 3);
    assert.equal(dto.canSubmit, true);
    assert.equal(dto.hasEnsembleTracks, false);
  });

  it('targetBpm ưu tiên row.targetBpm khi có', () => {
    const row = buildDetailRow({ targetBpm: 100, sheetMusic: { id: 's1', piece: buildPiece(90) } });
    const dto = AssignmentDTO.toDetail(row, listItemOf(row), detailExtra);
    assert.equal(dto.targetBpm, 100);
  });

  it('targetBpm lấy piece.bpm khi row.targetBpm là null', () => {
    const row = buildDetailRow({ targetBpm: null, sheetMusic: { id: 's1', piece: buildPiece(90) } });
    const dto = AssignmentDTO.toDetail(row, listItemOf(row), detailExtra);
    assert.equal(dto.targetBpm, 90);
  });

  it('targetBpm là null khi không có targetBpm và không có sheet nhạc', () => {
    const row = buildDetailRow({ targetBpm: null, sheetMusic: null });
    const dto = AssignmentDTO.toDetail(row, listItemOf(row), detailExtra);
    assert.equal(dto.targetBpm, null);
  });

  it('targetBpm = 0 được giữ nguyên là 0 và không fallback sang piece.bpm', () => {
    const row = buildDetailRow({ targetBpm: 0, sheetMusic: { id: 's1', piece: buildPiece(90) } });
    const dto = AssignmentDTO.toDetail(row, listItemOf(row), detailExtra);
    assert.equal(dto.targetBpm, 0);
  });

  it('rubric là null thì trả về mảng rỗng', () => {
    const row = buildDetailRow({ rubric: null });
    const dto = AssignmentDTO.toDetail(row, listItemOf(row), detailExtra);
    assert.deepEqual(dto.rubric, []);
  });

  it('rubric có tiêu chí thì ánh xạ đúng name và weight', () => {
    const row = buildDetailRow();
    const dto = AssignmentDTO.toDetail(row, listItemOf(row), detailExtra);
    assert.deepEqual(dto.rubric, [{ name: 'Nhịp', weight: 40 }, { name: 'Cao độ', weight: 60 }]);
  });

  it('sheetMusic là null thì sheetMusicId, pieceId và pieceTitle đều là null', () => {
    const row = buildDetailRow({ sheetMusic: null });
    const dto = AssignmentDTO.toDetail(row, listItemOf(row), detailExtra);
    assert.equal(dto.sheetMusicId, null);
    assert.equal(dto.pieceId, null);
    assert.equal(dto.pieceTitle, null);
  });

  it('sheetMusic có giá trị thì sheetMusicId, pieceId và pieceTitle được lấy đúng', () => {
    const row = buildDetailRow();
    const dto = AssignmentDTO.toDetail(row, listItemOf(row), detailExtra);
    assert.equal(dto.sheetMusicId, 's1');
    assert.equal(dto.pieceId, 'p1');
    assert.equal(dto.pieceTitle, 'Lý ngựa ô');
  });

  it('danh sách bài nộp được đảo ngược để mới nhất đứng đầu và đánh số attempt từ 1 theo thứ tự cũ đến mới', () => {
    const row = buildDetailRow({
      submissions: [
        buildSubmission({ id: 'oldest' }),
        buildSubmission({ id: 'middle' }),
        buildSubmission({ id: 'newest' })
      ]
    });
    const dto = AssignmentDTO.toDetail(row, listItemOf(row), detailExtra);
    assert.deepEqual(
      dto.submissions.map((s) => [s.id, s.attemptNumber]),
      [['newest', 3], ['middle', 2], ['oldest', 1]]
    );
  });

  it('không có bài nộp thì submissions là mảng rỗng', () => {
    const row = buildDetailRow({ submissions: [] });
    const dto = AssignmentDTO.toDetail(row, listItemOf(row), detailExtra);
    assert.deepEqual(dto.submissions, []);
  });
});

describe('AssignmentDTO (classes).toSubmissionItem', () => {
  it('comment là null khi bài nộp chưa có nhận xét', () => {
    const dto = AssignmentDTO.toSubmissionItem(buildSubmission({ comment: null }), 1);
    assert.equal(dto.comment, null);
  });

  it('comment được ánh xạ với updatedAt là chuỗi ISO', () => {
    const submission = buildSubmission({
      comment: { content: 'Tốt, cần giữ nhịp đều hơn', updatedAt: new Date('2026-11-12T09:30:00Z') }
    });
    const dto = AssignmentDTO.toSubmissionItem(submission, 2);
    assert.deepEqual(dto.comment, { content: 'Tốt, cần giữ nhịp đều hơn', updatedAt: '2026-11-12T09:30:00.000Z' });
  });

  it('submittedAt lấy từ createdAt dưới dạng chuỗi ISO', () => {
    const dto = AssignmentDTO.toSubmissionItem(buildSubmission(), 1);
    assert.equal(dto.submittedAt, '2026-11-10T08:00:00.000Z');
  });

  it('giữ nguyên id, attemptNumber, status và accuracy', () => {
    const dto = AssignmentDTO.toSubmissionItem(buildSubmission({ accuracy: null, status: 'PROCESSING' }), 4);
    assert.equal(dto.id, 'sub-1');
    assert.equal(dto.attemptNumber, 4);
    assert.equal(dto.status, 'PROCESSING');
    assert.equal(dto.accuracy, null);
  });
});
