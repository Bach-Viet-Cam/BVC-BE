import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import ExcelJS from 'exceljs';
import PrismaClientProvider from '../../../config/PrismaClient.ts';
import AuditLogger from '../../../lib/AuditLogger.ts';
import AppError from '../../../utils/AppError.ts';
import ClassConstant from '../constant/ClassConstant.ts';
import ImportRepository from '../repository/ImportRepository.ts';
import ClassAccessService from './ClassAccessService.ts';
import ClassFileImportService from './ClassFileImportService.ts';
import ImportService from './ImportService.ts';
import MemberService from './MemberService.ts';

const messages = ClassConstant.messages;
const fakeTx = {} as any;
const classRecord = { id: 'c1', name: 'DNH103.E1.H2', instrumentId: 'inst-1', ownerId: 'l1', status: 'ACTIVE' } as unknown as Backend.ClassRecord;
const log = (overrides: Partial<Backend.ImportLogRecord> = {}): Backend.ImportLogRecord => ({
  id: 'log-1', classId: 'c1', lecturerId: 'l1', fileName: 'ds.xlsx', status: 'PREVIEW', totalRows: 2,
  rows: [{ rowNumber: 2, studentCode: 'SE1', fullName: 'A', email: 'a@fpt.edu.vn' }], ...overrides
});
const validated = (isValid: boolean, rowNumber = 2): Backend.ValidatedStudentRow => ({
  rowNumber, studentCode: `SE${rowNumber}`, fullName: 'A', email: `a${rowNumber}@fpt.edu.vn`, isValid, reason: isValid ? null : 'lỗi', reasonField: isValid ? null : 'email', existingUserId: null
});
const rejectsWith = (promise: Promise<unknown>, statusCode: number, message?: string) =>
  assert.rejects(promise, (e: unknown) => e instanceof AppError && e.statusCode === statusCode && (message === undefined || e.message === message));

describe('ImportService', () => {
  const originalTransaction = PrismaClientProvider.instance.$transaction;

  beforeEach(() => {
    (PrismaClientProvider.instance as any).$transaction = async (arg: any) => (typeof arg === 'function' ? arg(fakeTx) : Promise.all(arg));
    mock.method(AuditLogger, 'record', async () => {});
    mock.method(ClassAccessService, 'assertOwnedClass', async () => classRecord);
  });
  afterEach(() => {
    (PrismaClientProvider.instance as any).$transaction = originalTransaction;
    mock.restoreAll();
  });

  describe('toRawRows', () => {
    it('chuyển dữ liệu lưu trữ về RawStudentRow, ép kiểu số và chuỗi', () => {
      assert.deepEqual(ImportService.toRawRows([{ rowNumber: '3', studentCode: 12, fullName: 'A', email: 'a@b.c' }]), [{ rowNumber: 3, studentCode: '12', fullName: 'A', email: 'a@b.c' }]);
    });
    it('biên: null/undefined thành chuỗi rỗng; không phải mảng trả mảng rỗng; mảng rỗng trả rỗng', () => {
      assert.deepEqual(ImportService.toRawRows([{ rowNumber: 2 }]), [{ rowNumber: 2, studentCode: '', fullName: '', email: '' }]);
      for (const bad of [null, undefined, 'x', 5, {}]) assert.deepEqual(ImportService.toRawRows(bad), []);
      assert.deepEqual(ImportService.toRawRows([]), []);
    });
  });

  describe('findOwnedLog', () => {
    it('trả log khi đúng lớp và đúng giảng viên', async () => {
      mock.method(ImportRepository, 'findLogById', async () => log());
      assert.equal((await ImportService.findOwnedLog('c1', 'l1', 'log-1')).id, 'log-1');
    });
    it('404 khi log không tồn tại, khác lớp hoặc khác giảng viên', async () => {
      for (const found of [null, log({ classId: 'other' }), log({ lecturerId: 'other' })]) {
        mock.method(ImportRepository, 'findLogById', async () => found);
        await rejectsWith(ImportService.findOwnedLog('c1', 'l1', 'log-1'), 404, messages.IMPORT_LOG_NOT_FOUND);
        mock.restoreAll();
        mock.method(ClassAccessService, 'assertOwnedClass', async () => classRecord);
      }
    });
  });

  describe('previewImport', () => {
    it('đọc file, kiểm tra dữ liệu và tạo log xem trước với số dòng hợp lệ / lỗi', async () => {
      mock.method(ClassFileImportService, 'readClassFile', async () => ({ className: 'DNH103.E1.H2', rows: [] }));
      mock.method(MemberService, 'validateAgainstDatabase', async () => ({ rows: [validated(true, 2), validated(false, 3), validated(true, 4)], context: {} }));
      mock.method(ImportRepository, 'createPreviewLog', async () => ({ id: 'log-1', fileName: 'ds.xlsx', status: 'PREVIEW' }));
      const dto = await ImportService.previewImport('c1', 'l1', { originalname: 'ds.xlsx' } as Backend.UploadedImportFile);
      assert.equal(dto.logId, 'log-1');
      assert.equal(dto.totalRows, 3);
      assert.equal(dto.validRows, 2);
      assert.equal(dto.errorRows, 1);
    });

    it('biên: file không có dòng nào cho tổng 0, hợp lệ 0, lỗi 0', async () => {
      mock.method(ClassFileImportService, 'readClassFile', async () => ({ className: 'DNH103.E1.H2', rows: [] }));
      mock.method(MemberService, 'validateAgainstDatabase', async () => ({ rows: [], context: {} }));
      mock.method(ImportRepository, 'createPreviewLog', async () => ({ id: 'log-1', fileName: 'ds.xlsx', status: 'PREVIEW' }));
      const dto = await ImportService.previewImport('c1', 'l1', { originalname: 'ds.xlsx' } as Backend.UploadedImportFile);
      assert.deepEqual([dto.totalRows, dto.validRows, dto.errorRows], [0, 0, 0]);
    });

    it('lỗi đọc file được ném ra và không tạo log', async () => {
      mock.method(ClassFileImportService, 'readClassFile', async () => { throw AppError.badRequest('file hỏng'); });
      const create = mock.method(ImportRepository, 'createPreviewLog', async () => ({}));
      await rejectsWith(ImportService.previewImport('c1', 'l1', { originalname: 'x.xlsx' } as Backend.UploadedImportFile), 400);
      assert.equal(create.mock.callCount(), 0);
    });
  });

  describe('confirmImport', () => {
    const stubValidate = (rows: Backend.ValidatedStudentRow[]) =>
      mock.method(MemberService, 'validateAgainstDatabase', async () => ({ rows, context: {} }));

    it('nhập các dòng hợp lệ, bỏ qua dòng lỗi, ghi audit và trả thông báo tổng kết', async () => {
      mock.method(ImportRepository, 'findLogById', async () => log());
      stubValidate([validated(true, 2), validated(false, 3), validated(true, 4)]);
      mock.method(ImportRepository, 'markConfirmed', async () => true);
      const enroll = mock.method(MemberService, 'enrollValidRows', async () => []);
      const result = await ImportService.confirmImport('c1', 'l1', 'log-1');
      assert.deepEqual([result.importedCount, result.skippedCount], [2, 1]);
      assert.equal(result.message, messages.importSummary(2, 1));
      assert.equal(enroll.mock.callCount(), 1);
      assert.equal((AuditLogger.record as any).mock.calls[0].arguments[0].action, ClassConstant.auditActions.IMPORT_CONFIRM);
    });

    it('biên: chỉ 1 dòng hợp lệ duy nhất vẫn được nhập (importedCount = 1, skipped = 0)', async () => {
      mock.method(ImportRepository, 'findLogById', async () => log());
      stubValidate([validated(true)]);
      mock.method(ImportRepository, 'markConfirmed', async () => true);
      mock.method(MemberService, 'enrollValidRows', async () => []);
      const result = await ImportService.confirmImport('c1', 'l1', 'log-1');
      assert.deepEqual([result.importedCount, result.skippedCount], [1, 0]);
    });

    it('biên: 0 dòng hợp lệ sau khi kiểm tra lại bị chặn 409 IMPORT_NO_VALID_ROWS', async () => {
      mock.method(ImportRepository, 'findLogById', async () => log());
      stubValidate([validated(false, 2), validated(false, 3)]);
      const mark = mock.method(ImportRepository, 'markConfirmed', async () => true);
      await rejectsWith(ImportService.confirmImport('c1', 'l1', 'log-1'), 409, messages.IMPORT_NO_VALID_ROWS);
      assert.equal(mark.mock.callCount(), 0);
    });

    it('biên: danh sách dòng rỗng cũng bị chặn như không có dòng hợp lệ', async () => {
      mock.method(ImportRepository, 'findLogById', async () => log({ rows: [] }));
      stubValidate([]);
      await rejectsWith(ImportService.confirmImport('c1', 'l1', 'log-1'), 409, messages.IMPORT_NO_VALID_ROWS);
    });

    it('chặn 409 khi log đã CONFIRMED hoặc CANCELLED', async () => {
      for (const status of ['CONFIRMED', 'CANCELLED'] as const) {
        mock.method(ImportRepository, 'findLogById', async () => log({ status }));
        await rejectsWith(ImportService.confirmImport('c1', 'l1', 'log-1'), 409, messages.IMPORT_ALREADY_PROCESSED);
        mock.method(ImportRepository, 'findLogById', async () => null);
      }
    });

    it('chặn 409 khi markConfirmed thất bại do đã bị xử lý đồng thời, không ghi thành viên', async () => {
      mock.method(ImportRepository, 'findLogById', async () => log());
      stubValidate([validated(true)]);
      mock.method(ImportRepository, 'markConfirmed', async () => false);
      const enroll = mock.method(MemberService, 'enrollValidRows', async () => []);
      await rejectsWith(ImportService.confirmImport('c1', 'l1', 'log-1'), 409, messages.IMPORT_ALREADY_PROCESSED);
      assert.equal(enroll.mock.callCount(), 0);
    });

    it('chuyển P2002 khi ghi thành viên thành 409 IMPORT_DATA_CHANGED', async () => {
      mock.method(ImportRepository, 'findLogById', async () => log());
      stubValidate([validated(true)]);
      mock.method(ImportRepository, 'markConfirmed', async () => true);
      mock.method(MemberService, 'enrollValidRows', async () => { throw { code: 'P2002' }; });
      await rejectsWith(ImportService.confirmImport('c1', 'l1', 'log-1'), 409, messages.IMPORT_DATA_CHANGED);
    });

    it('404 khi log không thuộc lớp / giảng viên', async () => {
      mock.method(ImportRepository, 'findLogById', async () => log({ lecturerId: 'someone-else' }));
      await rejectsWith(ImportService.confirmImport('c1', 'l1', 'log-1'), 404, messages.IMPORT_LOG_NOT_FOUND);
    });
  });

  describe('cancelImport', () => {
    it('hủy log đang PREVIEW', async () => {
      mock.method(ImportRepository, 'findLogById', async () => log());
      const cancel = mock.method(ImportRepository, 'markCancelled', async () => true);
      await ImportService.cancelImport('c1', 'l1', 'log-1');
      assert.equal(cancel.mock.callCount(), 1);
    });
    it('idempotent: log đã CANCELLED không báo lỗi và không ghi lại', async () => {
      mock.method(ImportRepository, 'findLogById', async () => log({ status: 'CANCELLED' }));
      const cancel = mock.method(ImportRepository, 'markCancelled', async () => true);
      await ImportService.cancelImport('c1', 'l1', 'log-1');
      assert.equal(cancel.mock.callCount(), 0);
    });
    it('409 khi log đã CONFIRMED', async () => {
      mock.method(ImportRepository, 'findLogById', async () => log({ status: 'CONFIRMED' }));
      await rejectsWith(ImportService.cancelImport('c1', 'l1', 'log-1'), 409, messages.IMPORT_ALREADY_PROCESSED);
    });
    it('409 khi markCancelled thất bại do bị xử lý đồng thời', async () => {
      mock.method(ImportRepository, 'findLogById', async () => log());
      mock.method(ImportRepository, 'markCancelled', async () => false);
      await rejectsWith(ImportService.cancelImport('c1', 'l1', 'log-1'), 409, messages.IMPORT_ALREADY_PROCESSED);
    });
    it('không yêu cầu lớp đang hoạt động (cho phép hủy khi lớp đã kết thúc)', async () => {
      mock.method(ImportRepository, 'findLogById', async () => log());
      mock.method(ImportRepository, 'markCancelled', async () => true);
      await ImportService.cancelImport('c1', 'l1', 'log-1');
      assert.equal((ClassAccessService.assertOwnedClass as any).mock.calls[0].arguments.length, 2);
    });
  });

  describe('buildTemplate', () => {
    it('sinh file xlsx với tên sheet, tiêu đề cột đúng và cố định dòng đầu', async () => {
      const buffer = await ImportService.buildTemplate();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
      const sheet = workbook.getWorksheet(ClassConstant.importFile.TEMPLATE_SHEET_NAME);
      assert.ok(sheet);
      assert.deepEqual((sheet.getRow(1).values as unknown[]).slice(1), [...ClassConstant.importFile.TEMPLATE_HEADERS]);
      assert.equal(sheet.rowCount, 1);
      assert.equal(sheet.views[0].state, 'frozen');
    });
  });
});

const reasons = ClassConstant.rowReasons;

const row = (reason: string | null): Backend.ValidatedStudentRow =>
  ({ rowNumber: 2, studentCode: 'SE1', fullName: 'A', email: 'a@fpt.edu.vn', isValid: reason === null, reason }) as Backend.ValidatedStudentRow;

describe('ImportService.assertFileMatchesClass', () => {
  it('accepts the same class code ignoring case and surrounding spaces', () => {
    assert.doesNotThrow(() => ImportService.assertFileMatchesClass('DNH103.E1.H2', ' dnh103.e1.h2 '));
  });

  it('rejects a file made for another class with the mismatch warning', () => {
    assert.throws(() => ImportService.assertFileMatchesClass('DNH103.E2.H2', 'DNH103.E1.H2'), {
      message: messages.IMPORT_CLASS_MISMATCH('DNH103.E2.H2', 'DNH103.E1.H2')
    });
  });
});

describe('ImportService.isEveryRowAlreadyInClass', () => {
  it('is true when every row is already a member', () => {
    assert.equal(ImportService.isEveryRowAlreadyInClass([row(reasons.ALREADY_IN_CLASS), row(reasons.ALREADY_IN_CLASS)]), true);
  });

  it('is false when at least one row is new', () => {
    assert.equal(ImportService.isEveryRowAlreadyInClass([row(reasons.ALREADY_IN_CLASS), row(null)]), false);
  });

  it('is false when the other rows fail for a different reason', () => {
    assert.equal(ImportService.isEveryRowAlreadyInClass([row(reasons.ALREADY_IN_CLASS), row(reasons.INVALID_EMAIL)]), false);
  });

  it('is false for an empty list', () => {
    assert.equal(ImportService.isEveryRowAlreadyInClass([]), false);
  });
});
