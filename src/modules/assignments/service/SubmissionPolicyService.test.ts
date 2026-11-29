import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import MemberRepository from '../../classes/repository/MemberRepository.ts';
import AssignmentConstant from '../constant/AssignmentConstant.ts';
import AssignmentRepository from '../repository/AssignmentRepository.ts';
import SubmissionPolicyService from './SubmissionPolicyService.ts';

function createMockAssignment(overrides: Record<string, unknown> = {}): Backend.AssignmentRecord {
  const base = {
    id: 'assignment-1',
    classId: 'class-1',
    status: 'PUBLISHED',
    deletedAt: null,
    class: { id: 'class-1', status: 'ACTIVE' }
  };
  return { ...base, ...overrides } as unknown as Backend.AssignmentRecord;
}

const membership = { id: 'm-s1', joinedAt: new Date('2026-09-02T00:00:00.000Z'), user: { id: 'student-1' } } as unknown as Backend.MemberRecord;

describe('SubmissionPolicyService', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  describe('canSubmit', () => {
    it('từ chối khi không tìm thấy bài tập', async () => {
      mock.method(AssignmentRepository, 'findById', async () => null);
      mock.method(MemberRepository, 'findActiveMembership', async () => membership);

      const result = await SubmissionPolicyService.canSubmit('student-1', 'assignment-1');
      assert.deepEqual(result, { allowed: false, reason: AssignmentConstant.messages.CANNOT_SUBMIT });
    });

    it('từ chối khi bài tập đã bị xóa mềm', async () => {
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignment({ deletedAt: new Date('2026-10-01T00:00:00.000Z') }));
      mock.method(MemberRepository, 'findActiveMembership', async () => membership);

      const result = await SubmissionPolicyService.canSubmit('student-1', 'assignment-1');
      assert.equal(result.allowed, false);
      assert.equal(result.reason, AssignmentConstant.messages.CANNOT_SUBMIT);
    });

    it('từ chối khi bài tập ở trạng thái DRAFT', async () => {
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignment({ status: 'DRAFT' }));
      mock.method(MemberRepository, 'findActiveMembership', async () => membership);

      const result = await SubmissionPolicyService.canSubmit('student-1', 'assignment-1');
      assert.equal(result.allowed, false);
      assert.equal(result.reason, AssignmentConstant.messages.CANNOT_SUBMIT);
    });

    it('từ chối khi bài tập ở trạng thái CLOSED', async () => {
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignment({ status: 'CLOSED' }));
      mock.method(MemberRepository, 'findActiveMembership', async () => membership);

      const result = await SubmissionPolicyService.canSubmit('student-1', 'assignment-1');
      assert.equal(result.allowed, false);
      assert.equal(result.reason, AssignmentConstant.messages.CANNOT_SUBMIT);
    });

    it('từ chối khi lớp đã kết thúc (ENDED)', async () => {
      mock.method(AssignmentRepository, 'findById', async () =>
        createMockAssignment({ class: { id: 'class-1', status: 'ENDED' } })
      );
      mock.method(MemberRepository, 'findActiveMembership', async () => membership);

      const result = await SubmissionPolicyService.canSubmit('student-1', 'assignment-1');
      assert.equal(result.allowed, false);
      assert.equal(result.reason, AssignmentConstant.messages.CANNOT_SUBMIT);
    });

    it('từ chối khi sinh viên không phải thành viên đang hoạt động của lớp', async () => {
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignment());
      mock.method(MemberRepository, 'findActiveMembership', async () => null);

      const result = await SubmissionPolicyService.canSubmit('student-x', 'assignment-1');
      assert.equal(result.allowed, false);
      assert.equal(result.reason, AssignmentConstant.messages.CANNOT_SUBMIT);
    });

    it('cho phép nộp khi bài tập PUBLISHED, lớp ACTIVE và sinh viên là thành viên', async () => {
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignment());
      const membershipMock = mock.method(MemberRepository, 'findActiveMembership', async () => membership);

      const result = await SubmissionPolicyService.canSubmit('student-1', 'assignment-1');
      assert.deepEqual(result, { allowed: true, reason: null });
      assert.equal(membershipMock.mock.callCount(), 1);
      assert.deepEqual(membershipMock.mock.calls[0].arguments.slice(0, 2), ['class-1', 'student-1']);
    });

    it('không kiểm tra thành viên khi bài tập đã không hợp lệ (short-circuit)', async () => {
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignment({ status: 'CLOSED' }));
      const membershipMock = mock.method(MemberRepository, 'findActiveMembership', async () => membership);

      await SubmissionPolicyService.canSubmit('student-1', 'assignment-1');
      assert.equal(membershipMock.mock.callCount(), 0);
    });
  });
});
