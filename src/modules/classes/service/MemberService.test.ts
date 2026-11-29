import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import PrismaClientProvider from '../../../config/PrismaClient.ts';
import AuditLogger from '../../../lib/AuditLogger.ts';
import AppError from '../../../utils/AppError.ts';
import AuthConstant from '../../auth/constant/AuthConstant.ts';
import ClassConstant from '../constant/ClassConstant.ts';
import MemberRepository from '../repository/MemberRepository.ts';
import ClassAccessService from './ClassAccessService.ts';
import MemberService from './MemberService.ts';

const messages = ClassConstant.messages;
const reasons = ClassConstant.rowReasons;
const STUDENT = AuthConstant.roles.STUDENT;
const TEACHER = AuthConstant.roles.TEACHER;
const fakeTx = {} as any;

const classRecord = { id: 'c1', instrumentId: 'inst-1', ownerId: 'l1', status: 'ACTIVE' } as unknown as Backend.ClassRecord;
const memberRecord = (id = 's1'): Backend.MemberRecord => ({
  id: `m-${id}`,
  joinedAt: new Date('2026-09-02T03:00:00.000Z'),
  user: { id, username: 'Nguyễn Văn A', email: 'a@fpt.edu.vn', studentCode: 'SE1', status: 'ACTIVE' }
});
const input = { studentCode: 'SE1', fullName: 'Nguyễn Văn A', email: 'a@fpt.edu.vn' };

describe('MemberService', () => {
  const originalTransaction = PrismaClientProvider.instance.$transaction;

  beforeEach(() => {
    (PrismaClientProvider.instance as any).$transaction = async (arg: any) => (typeof arg === 'function' ? arg(fakeTx) : Promise.all(arg));
    mock.method(AuditLogger, 'record', async () => {});
  });
  afterEach(() => {
    (PrismaClientProvider.instance as any).$transaction = originalTransaction;
    mock.restoreAll();
  });

  describe('listMembers', () => {
    it('trả về danh sách DTO, phân trang và tổng số thành viên của lớp', async () => {
      mock.method(ClassAccessService, 'assertOwnedClass', async () => classRecord);
      mock.method(MemberRepository, 'findMembers', async () => ({ members: [memberRecord()], total: 1, totalMembers: 5 }));
      const result = await MemberService.listMembers('c1', 'l1', { page: 2, limit: 10, accountStatus: 'ALL' } as Backend.MemberListQuery);
      assert.equal(result.items.length, 1);
      assert.equal(result.items[0].studentId, 's1');
      assert.equal(result.items[0].joinedAt, '2026-09-02T03:00:00.000Z');
      assert.deepEqual(result.pagination, { page: 2, limit: 10, total: 1 });
      assert.equal(result.totalMembers, 5);
    });

    it('biên: lớp chưa có thành viên trả về mảng rỗng và tổng 0', async () => {
      mock.method(ClassAccessService, 'assertOwnedClass', async () => classRecord);
      mock.method(MemberRepository, 'findMembers', async () => ({ members: [], total: 0, totalMembers: 0 }));
      const result = await MemberService.listMembers('c1', 'l1', { page: 1, limit: 20, accountStatus: 'ALL' } as Backend.MemberListQuery);
      assert.deepEqual(result.items, []);
      assert.equal(result.pagination.total, 0);
      assert.equal(result.totalMembers, 0);
    });

    it('cho phép xem lớp đã kết thúc (không yêu cầu requireActive)', async () => {
      const assertMock = mock.method(ClassAccessService, 'assertOwnedClass', async () => classRecord);
      mock.method(MemberRepository, 'findMembers', async () => ({ members: [], total: 0, totalMembers: 0 }));
      await MemberService.listMembers('c1', 'l1', { page: 1, limit: 20, accountStatus: 'ALL' } as Backend.MemberListQuery);
      assert.equal(assertMock.mock.calls[0].arguments.length, 2);
    });

    it('báo lỗi 404 khi người gọi không thuộc lớp', async () => {
      mock.method(ClassAccessService, 'assertOwnedClass', async () => { throw AppError.notFound(messages.CLASS_NOT_FOUND); });
      await assert.rejects(MemberService.listMembers('c1', 'x', { page: 1, limit: 20, accountStatus: 'ALL' } as Backend.MemberListQuery), (e: unknown) => e instanceof AppError && e.statusCode === 404);
    });
  });

  describe('lookupMember', () => {
    beforeEach(() => { mock.method(ClassAccessService, 'assertOwnedClass', async () => classRecord); });

    it('NEW khi email chưa có tài khoản', async () => {
      mock.method(MemberRepository, 'findUserByEmail', async () => null);
      assert.deepEqual(await MemberService.lookupMember('c1', 'l1', 'a@fpt.edu.vn'), { status: 'NEW', fullName: null, studentCode: null });
    });

    it('NOT_STUDENT khi tài khoản không phải sinh viên', async () => {
      mock.method(MemberRepository, 'findUserByEmail', async () => ({ id: 'u', email: 'a@fpt.edu.vn', studentCode: null, role: TEACHER, username: 'GV' }));
      assert.deepEqual(await MemberService.lookupMember('c1', 'l1', 'a@fpt.edu.vn'), { status: 'NOT_STUDENT', fullName: null, studentCode: null });
    });

    it('STUDENT khi là sinh viên chưa ở trong lớp, trả về họ tên và mã', async () => {
      mock.method(MemberRepository, 'findUserByEmail', async () => ({ id: 'u', email: 'a@fpt.edu.vn', studentCode: 'SE1', role: STUDENT, username: 'Nguyễn Văn A' }));
      mock.method(MemberRepository, 'findActiveMembership', async () => null);
      assert.deepEqual(await MemberService.lookupMember('c1', 'l1', 'a@fpt.edu.vn'), { status: 'STUDENT', fullName: 'Nguyễn Văn A', studentCode: 'SE1' });
    });

    it('ALREADY_IN_CLASS khi sinh viên đã là thành viên đang hoạt động', async () => {
      mock.method(MemberRepository, 'findUserByEmail', async () => ({ id: 'u', email: 'a@fpt.edu.vn', studentCode: 'SE1', role: STUDENT, username: 'A' }));
      mock.method(MemberRepository, 'findActiveMembership', async () => memberRecord('u'));
      assert.equal((await MemberService.lookupMember('c1', 'l1', 'a@fpt.edu.vn')).status, 'ALREADY_IN_CLASS');
    });

    it('biên: username rỗng trả fullName = null; studentCode null được giữ nguyên', async () => {
      mock.method(MemberRepository, 'findUserByEmail', async () => ({ id: 'u', email: 'a@fpt.edu.vn', studentCode: null, role: STUDENT, username: '' }));
      mock.method(MemberRepository, 'findActiveMembership', async () => null);
      assert.deepEqual(await MemberService.lookupMember('c1', 'l1', 'a@fpt.edu.vn'), { status: 'STUDENT', fullName: null, studentCode: null });
    });

    it('yêu cầu lớp đang hoạt động (lớp kết thúc bị chặn 409)', async () => {
      mock.restoreAll();
      mock.method(ClassAccessService, 'assertOwnedClass', async () => { throw AppError.conflict(messages.CLASS_FINISHED, { code: 'MSG-08' }); });
      await assert.rejects(MemberService.lookupMember('c1', 'l1', 'a@fpt.edu.vn'), (e: unknown) => e instanceof AppError && e.statusCode === 409);
    });
  });

  describe('buildValidationContext', () => {
    it('chuẩn hóa email/mã khi tra cứu và lập chỉ mục theo chữ thường / chữ hoa', async () => {
      const find = mock.method(MemberRepository, 'findUsersByEmailsOrCodes', async () => [{ id: 'u1', email: 'A@FPT.edu.vn', studentCode: 'se1', role: STUDENT }]);
      mock.method(MemberRepository, 'findActiveMemberIds', async () => new Set(['u1']));
      const context = await MemberService.buildValidationContext('c1', [{ rowNumber: 2, studentCode: ' se1 ', fullName: 'A', email: ' A@FPT.edu.vn ' }], fakeTx);
      assert.deepEqual(find.mock.calls[0].arguments.slice(0, 2), [['a@fpt.edu.vn'], ['SE1']]);
      assert.equal(context.usersByEmail.get('a@fpt.edu.vn')?.id, 'u1');
      assert.equal(context.usersByStudentCode.get('SE1')?.id, 'u1');
      assert.equal(context.activeMemberIds.has('u1'), true);
      assert.equal(context.studentRole, STUDENT);
    });

    it('biên: classId = null (lớp chưa tồn tại) không truy vấn thành viên', async () => {
      mock.method(MemberRepository, 'findUsersByEmailsOrCodes', async () => []);
      const members = mock.method(MemberRepository, 'findActiveMemberIds', async () => new Set(['x']));
      const context = await MemberService.buildValidationContext(null, [], fakeTx);
      assert.equal(members.mock.callCount(), 0);
      assert.equal(context.activeMemberIds.size, 0);
    });

    it('biên: bỏ qua email và mã rỗng khi tra cứu; user không có mã không vào usersByStudentCode', async () => {
      const find = mock.method(MemberRepository, 'findUsersByEmailsOrCodes', async () => [{ id: 'u2', email: 'b@fpt.edu.vn', studentCode: null, role: STUDENT }]);
      const context = await MemberService.buildValidationContext(null, [{ rowNumber: 2, studentCode: '', fullName: '', email: '' }, { rowNumber: 3, studentCode: 'SE2', fullName: 'B', email: 'b@fpt.edu.vn' }], fakeTx);
      assert.deepEqual(find.mock.calls[0].arguments.slice(0, 2), [['b@fpt.edu.vn'], ['SE2']]);
      assert.equal(context.usersByStudentCode.size, 0);
    });
  });

  describe('enrollValidRows', () => {
    const row = (overrides: Partial<Backend.ValidatedStudentRow>): Backend.ValidatedStudentRow => ({
      rowNumber: 2, studentCode: 'SE1', fullName: 'A', email: 'a@fpt.edu.vn', isValid: true, reason: null, reasonField: null, existingUserId: null, ...overrides
    });
    const context = (users: Backend.ExistingUserSnapshot[] = []): Backend.StudentValidationContext => ({
      usersByEmail: new Map(users.map((user) => [user.email, user])),
      usersByStudentCode: new Map(),
      activeMemberIds: new Set(),
      studentRole: STUDENT
    });

    it('tạo tài khoản PENDING cho email mới, gắn mã cho sinh viên chưa có mã, giữ thứ tự dòng', async () => {
      mock.method(MemberRepository, 'createPendingStudent', async () => ({ id: 'new-1' }));
      const setCode = mock.method(MemberRepository, 'setStudentCode', async () => {});
      const create = mock.method(MemberRepository, 'createMembers', async () => {});
      const ids = await MemberService.enrollValidRows('c1', 'l1', [
        row({ email: 'new@fpt.edu.vn' }),
        row({ email: 'old@fpt.edu.vn', studentCode: 'SE9' }),
        row({ email: 'coded@fpt.edu.vn', studentCode: 'SE8' })
      ], context([
        { id: 'old', email: 'old@fpt.edu.vn', studentCode: null, role: STUDENT },
        { id: 'coded', email: 'coded@fpt.edu.vn', studentCode: 'SE8', role: STUDENT }
      ]), { source: 'IMPORT', instrumentId: 'inst-1', importLogId: 'log-1' }, fakeTx);
      assert.deepEqual(ids, ['new-1', 'old', 'coded']);
      assert.equal(setCode.mock.callCount(), 1);
      assert.deepEqual(setCode.mock.calls[0].arguments.slice(0, 2), ['old', 'SE9']);
      const members = create.mock.calls[0].arguments[0] as any[];
      assert.equal(members.length, 3);
      assert.deepEqual(members[0], { classId: 'c1', studentId: 'new-1', instrumentId: 'inst-1', source: 'IMPORT', addedById: 'l1', importLogId: 'log-1' });
    });

    it('biên: bỏ qua dòng không hợp lệ; không có dòng hợp lệ thì vẫn gọi createMembers với mảng rỗng', async () => {
      const createUser = mock.method(MemberRepository, 'createPendingStudent', async () => ({ id: 'x' }));
      const create = mock.method(MemberRepository, 'createMembers', async () => {});
      const ids = await MemberService.enrollValidRows('c1', 'l1', [row({ isValid: false, reason: 'lỗi' })], context(), { source: 'MANUAL', instrumentId: 'inst-1' }, fakeTx);
      assert.deepEqual(ids, []);
      assert.equal(createUser.mock.callCount(), 0);
      assert.deepEqual(create.mock.calls[0].arguments[0], []);
    });
  });

  describe('rowError', () => {
    it('lý do xung đột dữ liệu trả 409, lỗi định dạng trả 400', () => {
      for (const reason of [reasons.ALREADY_IN_CLASS, reasons.CODE_BELONGS_TO_OTHER_EMAIL, reasons.EMAIL_HAS_OTHER_CODE, reasons.EMAIL_NOT_STUDENT]) {
        assert.equal(MemberService.rowError({ reason, reasonField: 'email' } as Backend.ValidatedStudentRow).statusCode, 409, reason);
      }
      for (const reason of [reasons.INVALID_EMAIL, reasons.missing('Email'), reasons.tooLong('Họ tên', 100), reasons.duplicateInFile(2)]) {
        assert.equal(MemberService.rowError({ reason, reasonField: 'email' } as Backend.ValidatedStudentRow).statusCode, 400, reason);
      }
    });

    it('biên: reason và reasonField null vẫn tạo lỗi 400 trên trường email', () => {
      const error = MemberService.rowError({ reason: null, reasonField: null } as Backend.ValidatedStudentRow);
      assert.equal(error.statusCode, 400);
    });
  });

  describe('runEnrollmentGuarded', () => {
    it('trả kết quả khi không lỗi', async () => {
      assert.equal(await MemberService.runEnrollmentGuarded(async () => 7), 7);
    });
    it('đổi P2002 thành 409 IMPORT_DATA_CHANGED', async () => {
      await assert.rejects(MemberService.runEnrollmentGuarded(async () => { throw { code: 'P2002' }; }), (e: unknown) => e instanceof AppError && e.statusCode === 409 && e.message === messages.IMPORT_DATA_CHANGED);
    });
    it('ném lại lỗi khác nguyên vẹn', async () => {
      const original = new Error('boom');
      await assert.rejects(MemberService.runEnrollmentGuarded(async () => { throw original; }), (e: unknown) => e === original);
    });
  });

  describe('addMember', () => {
    beforeEach(() => { mock.method(ClassAccessService, 'assertOwnedClass', async () => classRecord); });
    const stubValid = () => {
      mock.method(MemberService, 'validateAgainstDatabase', async (_c: unknown, rows: Backend.RawStudentRow[]) => ({
        rows: [{ ...rows[0], isValid: true, reason: null, reasonField: null, existingUserId: null }],
        context: { usersByEmail: new Map(), usersByStudentCode: new Map(), activeMemberIds: new Set(), studentRole: STUDENT }
      }));
    };

    it('thêm thành công, ghi audit và trả về MemberDTO', async () => {
      stubValid();
      mock.method(MemberService, 'enrollValidRows', async () => ['s1']);
      mock.method(MemberRepository, 'findActiveMembership', async () => memberRecord('s1'));
      const dto = await MemberService.addMember('c1', 'l1', input);
      assert.equal(dto.studentId, 's1');
      assert.equal((AuditLogger.record as any).mock.callCount(), 1);
      assert.equal((AuditLogger.record as any).mock.calls[0].arguments[0].action, ClassConstant.auditActions.MEMBER_ADD);
    });

    it('báo lỗi 409 khi sinh viên đã có trong lớp, không ghi audit', async () => {
      mock.method(MemberService, 'validateAgainstDatabase', async (_c: unknown, rows: Backend.RawStudentRow[]) => ({
        rows: [{ ...rows[0], isValid: false, reason: reasons.ALREADY_IN_CLASS, reasonField: 'email', existingUserId: 's1' }],
        context: {}
      }));
      await assert.rejects(MemberService.addMember('c1', 'l1', input), (e: unknown) => e instanceof AppError && e.statusCode === 409);
      assert.equal((AuditLogger.record as any).mock.callCount(), 0);
    });

    it('báo lỗi 400 khi dữ liệu dòng không hợp lệ (email sai)', async () => {
      mock.method(MemberService, 'validateAgainstDatabase', async (_c: unknown, rows: Backend.RawStudentRow[]) => ({
        rows: [{ ...rows[0], isValid: false, reason: reasons.INVALID_EMAIL, reasonField: 'email', existingUserId: null }],
        context: {}
      }));
      await assert.rejects(MemberService.addMember('c1', 'l1', input), (e: unknown) => e instanceof AppError && e.statusCode === 400);
    });

    it('chuyển P2002 khi đồng thời thêm thành 409 IMPORT_DATA_CHANGED', async () => {
      stubValid();
      mock.method(MemberService, 'enrollValidRows', async () => { throw { code: 'P2002' }; });
      await assert.rejects(MemberService.addMember('c1', 'l1', input), (e: unknown) => e instanceof AppError && e.statusCode === 409 && e.message === messages.IMPORT_DATA_CHANGED);
    });

    it('báo lỗi 404 khi không đọc lại được thành viên sau khi thêm', async () => {
      stubValid();
      mock.method(MemberService, 'enrollValidRows', async () => ['s1']);
      mock.method(MemberRepository, 'findActiveMembership', async () => null);
      await assert.rejects(MemberService.addMember('c1', 'l1', input), (e: unknown) => e instanceof AppError && e.statusCode === 404 && e.message === messages.MEMBER_NOT_FOUND);
    });

    it('lớp đã kết thúc: lỗi 409 và không mở transaction', async () => {
      mock.restoreAll();
      mock.method(AuditLogger, 'record', async () => {});
      mock.method(ClassAccessService, 'assertOwnedClass', async () => { throw AppError.conflict(messages.CLASS_FINISHED, { code: 'MSG-08' }); });
      await assert.rejects(MemberService.addMember('c1', 'l1', input), (e: unknown) => e instanceof AppError && e.statusCode === 409);
    });
  });

  describe('removeMember', () => {
    beforeEach(() => { mock.method(ClassAccessService, 'assertOwnedClass', async () => classRecord); });

    it('xóa mềm thành viên và ghi audit', async () => {
      mock.method(MemberRepository, 'findActiveMembership', async () => memberRecord('s1'));
      const soft = mock.method(MemberRepository, 'softRemoveMember', async () => {});
      await MemberService.removeMember('c1', 'l1', 's1');
      assert.deepEqual(soft.mock.calls[0].arguments.slice(0, 2), ['m-s1', 'l1']);
      assert.equal((AuditLogger.record as any).mock.calls[0].arguments[0].action, ClassConstant.auditActions.MEMBER_REMOVE);
    });

    it('báo lỗi 404 khi sinh viên không còn là thành viên đang hoạt động', async () => {
      mock.method(MemberRepository, 'findActiveMembership', async () => null);
      const soft = mock.method(MemberRepository, 'softRemoveMember', async () => {});
      await assert.rejects(MemberService.removeMember('c1', 'l1', 's1'), (e: unknown) => e instanceof AppError && e.statusCode === 404 && e.message === messages.MEMBER_NOT_FOUND);
      assert.equal(soft.mock.callCount(), 0);
    });
  });
});
