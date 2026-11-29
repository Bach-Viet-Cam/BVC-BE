import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import PrismaClientProvider from '../../../config/PrismaClient.ts';
import AuditLogger from '../../../lib/AuditLogger.ts';
import AppError from '../../../utils/AppError.ts';
import ClassConstant from '../constant/ClassConstant.ts';
import ClassLecturerRepository from '../repository/ClassLecturerRepository.ts';
import ClassAccessService from './ClassAccessService.ts';
import ClassLecturerService from './ClassLecturerService.ts';

const messages = ClassConstant.messages;
const fakeTx = {} as any;
const rejectsWith = (promise: Promise<unknown>, statusCode: number, message?: string) =>
  assert.rejects(promise, (e: unknown) => e instanceof AppError && e.statusCode === statusCode && (message === undefined || e.message === message));

describe('ClassLecturerService', () => {
  const originalTransaction = PrismaClientProvider.instance.$transaction;

  beforeEach(() => {
    (PrismaClientProvider.instance as any).$transaction = async (arg: any) => (typeof arg === 'function' ? arg(fakeTx) : Promise.all(arg));
    mock.method(AuditLogger, 'record', async () => {});
  });
  afterEach(() => {
    (PrismaClientProvider.instance as any).$transaction = originalTransaction;
    mock.restoreAll();
  });

  describe('assertAssignableLecturers', () => {
    it('biên: danh sách rỗng hợp lệ và không truy vấn DB', async () => {
      const find = mock.method(ClassLecturerRepository, 'findAssignableLecturers', async () => []);
      await ClassLecturerService.assertAssignableLecturers([], 'owner');
      assert.equal(find.mock.callCount(), 0);
    });

    it('từ chối khi danh sách chứa chính chủ lớp (400, trường coLecturerIds)', async () => {
      const find = mock.method(ClassLecturerRepository, 'findAssignableLecturers', async () => []);
      await rejectsWith(ClassLecturerService.assertAssignableLecturers(['a', 'owner'], 'owner'), 400, messages.LECTURER_IS_OWNER);
      assert.equal(find.mock.callCount(), 0);
    });

    it('hợp lệ khi tất cả đều tìm thấy (1 và nhiều phần tử)', async () => {
      mock.method(ClassLecturerRepository, 'findAssignableLecturers', async (ids: string[]) => ids.map((id) => ({ id })));
      await ClassLecturerService.assertAssignableLecturers(['a'], 'owner');
      await ClassLecturerService.assertAssignableLecturers(['a', 'b', 'c'], 'owner');
    });

    it('từ chối khi thiếu 1 giảng viên (khóa / không tồn tại / không phải giảng viên)', async () => {
      mock.method(ClassLecturerRepository, 'findAssignableLecturers', async () => [{ id: 'a' }]);
      await rejectsWith(ClassLecturerService.assertAssignableLecturers(['a', 'b'], 'owner'), 400, messages.LECTURER_UNAVAILABLE);
    });

    it('từ chối khi không tìm thấy ai', async () => {
      mock.method(ClassLecturerRepository, 'findAssignableLecturers', async () => []);
      await rejectsWith(ClassLecturerService.assertAssignableLecturers(['a'], 'owner'), 400, messages.LECTURER_UNAVAILABLE);
    });
  });

  describe('addLecturer', () => {
    const lecturer = { id: 'l2', username: 'GV 2', email: 'l2@fpt.edu.vn' };

    it('thêm thành công, ghi audit và trả LecturerDTO', async () => {
      mock.method(ClassAccessService, 'assertPrimaryLecturer', async () => ({}));
      mock.method(ClassLecturerRepository, 'findAssignableLecturers', async () => [{ id: 'l2' }]);
      mock.method(ClassLecturerRepository, 'create', async () => lecturer);
      const dto = await ClassLecturerService.addLecturer('c1', 'owner', 'l2');
      assert.deepEqual(dto, { id: 'l2', fullName: 'GV 2', email: 'l2@fpt.edu.vn' });
      assert.equal((AuditLogger.record as any).mock.calls[0].arguments[0].action, ClassConstant.auditActions.LECTURER_ADD);
    });

    it('yêu cầu giảng viên chính và lớp đang hoạt động', async () => {
      const assertMock = mock.method(ClassAccessService, 'assertPrimaryLecturer', async () => ({}));
      mock.method(ClassLecturerRepository, 'findAssignableLecturers', async () => [{ id: 'l2' }]);
      mock.method(ClassLecturerRepository, 'create', async () => lecturer);
      await ClassLecturerService.addLecturer('c1', 'owner', 'l2');
      assert.deepEqual(assertMock.mock.calls[0].arguments, ['c1', 'owner', { requireActive: true }]);
    });

    it('403 khi người gọi là giảng viên cùng dạy, không tạo bản ghi', async () => {
      mock.method(ClassAccessService, 'assertPrimaryLecturer', async () => { throw AppError.forbidden(messages.LECTURER_MANAGE_FORBIDDEN); });
      const create = mock.method(ClassLecturerRepository, 'create', async () => lecturer);
      await rejectsWith(ClassLecturerService.addLecturer('c1', 'co', 'l2'), 403, messages.LECTURER_MANAGE_FORBIDDEN);
      assert.equal(create.mock.callCount(), 0);
    });

    it('400 khi tự thêm chính chủ lớp', async () => {
      mock.method(ClassAccessService, 'assertPrimaryLecturer', async () => ({}));
      await rejectsWith(ClassLecturerService.addLecturer('c1', 'owner', 'owner'), 400, messages.LECTURER_IS_OWNER);
    });

    it('400 khi giảng viên bị khóa / không tồn tại', async () => {
      mock.method(ClassAccessService, 'assertPrimaryLecturer', async () => ({}));
      mock.method(ClassLecturerRepository, 'findAssignableLecturers', async () => []);
      await rejectsWith(ClassLecturerService.addLecturer('c1', 'owner', 'l2'), 400, messages.LECTURER_UNAVAILABLE);
    });

    it('409 LECTURER_ALREADY_ADDED khi vi phạm unique (P2002); lỗi khác được ném lại', async () => {
      mock.method(ClassAccessService, 'assertPrimaryLecturer', async () => ({}));
      mock.method(ClassLecturerRepository, 'findAssignableLecturers', async () => [{ id: 'l2' }]);
      mock.method(ClassLecturerRepository, 'create', async () => { throw { code: 'P2002' }; });
      await rejectsWith(ClassLecturerService.addLecturer('c1', 'owner', 'l2'), 409, messages.LECTURER_ALREADY_ADDED);
      mock.restoreAll();
      mock.method(AuditLogger, 'record', async () => {});
      mock.method(ClassAccessService, 'assertPrimaryLecturer', async () => ({}));
      mock.method(ClassLecturerRepository, 'findAssignableLecturers', async () => [{ id: 'l2' }]);
      const boom = new Error('boom');
      mock.method(ClassLecturerRepository, 'create', async () => { throw boom; });
      await assert.rejects(ClassLecturerService.addLecturer('c1', 'owner', 'l2'), (e: unknown) => e === boom);
    });
  });

  describe('removeLecturer', () => {
    beforeEach(() => { mock.method(ClassAccessService, 'assertPrimaryLecturer', async () => ({})); });

    it('gỡ thành công và ghi audit', async () => {
      mock.method(ClassLecturerRepository, 'deleteByLecturer', async () => 1);
      await ClassLecturerService.removeLecturer('c1', 'owner', 'l2');
      assert.equal((AuditLogger.record as any).mock.calls[0].arguments[0].action, ClassConstant.auditActions.LECTURER_REMOVE);
    });

    it('biên: không xóa được dòng nào (count = 0) báo 404 và không ghi audit', async () => {
      mock.method(ClassLecturerRepository, 'deleteByLecturer', async () => 0);
      await rejectsWith(ClassLecturerService.removeLecturer('c1', 'owner', 'l2'), 404, messages.LECTURER_NOT_IN_CLASS);
      assert.equal((AuditLogger.record as any).mock.callCount(), 0);
    });

    it('403 cho giảng viên cùng dạy; 409 cho lớp đã kết thúc', async () => {
      mock.restoreAll();
      mock.method(AuditLogger, 'record', async () => {});
      mock.method(ClassAccessService, 'assertPrimaryLecturer', async () => { throw AppError.forbidden(messages.LECTURER_MANAGE_FORBIDDEN); });
      await rejectsWith(ClassLecturerService.removeLecturer('c1', 'co', 'l2'), 403);
      mock.restoreAll();
      mock.method(AuditLogger, 'record', async () => {});
      mock.method(ClassAccessService, 'assertPrimaryLecturer', async () => { throw AppError.conflict(messages.CLASS_FINISHED, { code: 'MSG-08' }); });
      await rejectsWith(ClassLecturerService.removeLecturer('c1', 'owner', 'l2'), 409);
    });
  });

  describe('lookupLecturers', () => {
    it('trả danh sách DTO và loại trừ người xem', async () => {
      const search = mock.method(ClassLecturerRepository, 'searchLecturersByEmail', async () => [{ id: 'l2', username: 'GV 2', email: 'l2@fpt.edu.vn' }]);
      const result = await ClassLecturerService.lookupLecturers('viewer', 'l2');
      assert.deepEqual(result, [{ id: 'l2', fullName: 'GV 2', email: 'l2@fpt.edu.vn' }]);
      assert.deepEqual(search.mock.calls[0].arguments, ['l2', 'viewer']);
    });
    it('biên: không có kết quả trả mảng rỗng', async () => {
      mock.method(ClassLecturerRepository, 'searchLecturersByEmail', async () => []);
      assert.deepEqual(await ClassLecturerService.lookupLecturers('viewer', 'zzz'), []);
    });
  });
});
