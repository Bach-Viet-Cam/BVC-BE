import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import AppError from '../../../utils/AppError.ts';
import ClassConstant from '../../classes/constant/ClassConstant.ts';
import AssignmentConstant from '../constant/AssignmentConstant.ts';
import AssignmentRepository from '../repository/AssignmentRepository.ts';
import AssignmentAccessService from './AssignmentAccessService.ts';

function createMockAssignment(overrides: Record<string, unknown> = {}): Backend.AssignmentRecord {
  const base = {
    id: 'assignment-1',
    classId: 'class-1',
    status: 'PUBLISHED',
    deletedAt: null,
    class: {
      id: 'class-1',
      ownerId: 'lecturer-primary',
      status: 'ACTIVE',
      coLecturers: [{ lecturerId: 'lecturer-co' }]
    }
  };
  return { ...base, ...overrides } as unknown as Backend.AssignmentRecord;
}

describe('AssignmentAccessService', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  describe('assertOwnedAssignment', () => {
    it('báo lỗi 404 khi bài tập không tồn tại', async () => {
      mock.method(AssignmentRepository, 'findById', async () => null);

      await assert.rejects(
        AssignmentAccessService.assertOwnedAssignment('non-existent', 'lecturer-primary'),
        (err: unknown) =>
          err instanceof AppError &&
          err.statusCode === 404 &&
          err.message === AssignmentConstant.messages.ASSIGNMENT_NOT_FOUND
      );
    });

    it('báo lỗi 404 khi bài tập đã bị xóa mềm (deletedAt có giá trị)', async () => {
      mock.method(AssignmentRepository, 'findById', async () =>
        createMockAssignment({ deletedAt: new Date('2026-10-01T00:00:00.000Z') })
      );

      await assert.rejects(
        AssignmentAccessService.assertOwnedAssignment('assignment-1', 'lecturer-primary'),
        (err: unknown) =>
          err instanceof AppError &&
          err.statusCode === 404 &&
          err.message === AssignmentConstant.messages.ASSIGNMENT_NOT_FOUND
      );
    });

    it('báo lỗi 404 khi giảng viên không phụ trách lớp chứa bài tập (không tiết lộ sự tồn tại)', async () => {
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignment());

      await assert.rejects(
        AssignmentAccessService.assertOwnedAssignment('assignment-1', 'stranger-lecturer'),
        (err: unknown) =>
          err instanceof AppError &&
          err.statusCode === 404 &&
          err.message === AssignmentConstant.messages.ASSIGNMENT_NOT_FOUND
      );
    });

    it('báo lỗi 404 khi lecturerId rỗng', async () => {
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignment());

      await assert.rejects(
        AssignmentAccessService.assertOwnedAssignment('assignment-1', ''),
        (err: unknown) => err instanceof AppError && err.statusCode === 404
      );
    });

    it('trả về bản ghi bài tập khi người gọi là giảng viên chính', async () => {
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignment());

      const result = await AssignmentAccessService.assertOwnedAssignment('assignment-1', 'lecturer-primary');
      assert.equal(result.id, 'assignment-1');
    });

    it('trả về bản ghi bài tập khi người gọi là giảng viên cùng dạy', async () => {
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignment());

      const result = await AssignmentAccessService.assertOwnedAssignment('assignment-1', 'lecturer-co');
      assert.equal(result.id, 'assignment-1');
    });

    it('trả về bản ghi khi lớp đã kết thúc nhưng không yêu cầu requireActiveClass (chỉ đọc)', async () => {
      const record = createMockAssignment({
        class: { id: 'class-1', ownerId: 'lecturer-primary', status: 'ENDED', coLecturers: [] }
      });
      mock.method(AssignmentRepository, 'findById', async () => record);

      const result = await AssignmentAccessService.assertOwnedAssignment('assignment-1', 'lecturer-primary');
      assert.equal(result.id, 'assignment-1');
    });

    it('báo lỗi 409 MSG-08 khi yêu cầu lớp đang hoạt động nhưng lớp đã kết thúc', async () => {
      const record = createMockAssignment({
        class: { id: 'class-1', ownerId: 'lecturer-primary', status: 'ENDED', coLecturers: [] }
      });
      mock.method(AssignmentRepository, 'findById', async () => record);

      await assert.rejects(
        AssignmentAccessService.assertOwnedAssignment('assignment-1', 'lecturer-primary', { requireActiveClass: true }),
        (err: unknown) =>
          err instanceof AppError &&
          err.statusCode === 409 &&
          err.code === 'MSG-08' &&
          err.message === ClassConstant.messages.CLASS_FINISHED
      );
    });

    it('trả về bản ghi khi yêu cầu lớp đang hoạt động và lớp đang ACTIVE', async () => {
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignment());

      const result = await AssignmentAccessService.assertOwnedAssignment('assignment-1', 'lecturer-primary', { requireActiveClass: true });
      assert.equal(result.id, 'assignment-1');
    });
  });
});
