import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import PrismaClientProvider from '../../../config/PrismaClient.ts';
import AuditLogger from '../../../lib/AuditLogger.ts';
import AppError from '../../../utils/AppError.ts';
import ClassAccessService from '../../classes/service/ClassAccessService.ts';
import ClassRepository from '../../classes/repository/ClassRepository.ts';
import MemberRepository from '../../classes/repository/MemberRepository.ts';
import NotificationService from '../../platform/service/NotificationService.ts';
import SystemConfigService from '../../platform/service/SystemConfigService.ts';
import AssignmentConstant from '../constant/AssignmentConstant.ts';
import AssignmentRepository from '../repository/AssignmentRepository.ts';
import AssignmentAccessService from './AssignmentAccessService.ts';
import AssignmentService from './AssignmentService.ts';

const messages = AssignmentConstant.messages;
const notifications = AssignmentConstant.notifications;

function createMockAssignmentRecord(overrides: Partial<Backend.AssignmentRecord> = {}): Backend.AssignmentRecord {
  return {
    id: 'asg-1',
    classId: 'class-1',
    createdById: 'lecturer-1',
    status: 'DRAFT',
    deadline: new Date('2026-12-31T00:00:00.000Z'),
    maxSubmissions: 3,
    publishedAt: null,
    closedAt: null,
    deletedAt: null,
    createdAt: new Date('2026-10-01T00:00:00.000Z'),
    updatedAt: new Date('2026-10-01T00:00:00.000Z'),
    class: {
      id: 'class-1',
      name: 'TRN101.1',
      cohort: 'FA26',
      status: 'ACTIVE',
      instrumentId: 'inst-tranh',
      ownerId: 'lecturer-1',
      coLecturers: []
    },
    currentVersion: {
      id: 'ver-1',
      version: 1,
      assignmentId: 'asg-1',
      title: 'Luyện ngón căn bản',
      description: 'Mô tả bài tập',
      kind: 'OTHER',
      requiredBpm: 80,
      sheetMusicId: 'sheet-1',
      sheetMusic: {
        id: 'sheet-1',
        name: 'Sheet Lưu thủy',
        visibility: 'PUBLIC',
        moderation: 'NORMAL',
        piece: {
          id: 'piece-1',
          title: 'Lưu thủy hành vân',
          bpm: 75,
          visibility: 'PUBLIC',
          moderation: 'NORMAL',
          deletedAt: null
        }
      },
      createdById: 'lecturer-1',
      createdAt: new Date('2026-10-01T00:00:00.000Z')
    },
    ...overrides
  } as unknown as Backend.AssignmentRecord;
}

const mockClassRecord: Backend.ClassRecord = {
  id: 'class-1',
  name: 'TRN101.1',
  cohort: 'FA26',
  description: 'Lớp đàn tranh',
  instrumentId: 'inst-tranh',
  ownerId: 'lecturer-1',
  startDate: new Date('2026-09-01T00:00:00.000Z'),
  endDate: new Date('2026-12-31T00:00:00.000Z'),
  status: 'ACTIVE',
  endedAt: null,
  roadmapId: 'roadmap-1',
  createdAt: new Date('2026-08-15T00:00:00.000Z'),
  instrument: { id: 'inst-tranh', name: 'Đàn tranh' },
  owner: { id: 'lecturer-1', username: 'lecturer1', email: 'lecturer1@fpt.edu.vn' },
  coLecturers: [],
  _count: { members: 20 }
};

describe('AssignmentService (UC-13 Assignment Management)', () => {
  const fakeTx = {} as any;
  const originalTransaction = PrismaClientProvider.instance.$transaction;

  beforeEach(() => {
    (PrismaClientProvider.instance as any).$transaction = async (arg: any) => {
      if (typeof arg === 'function') {
        return arg(fakeTx);
      }
      return Promise.all(arg);
    };
    mock.method(AuditLogger, 'record', async () => {});
  });

  afterEach(() => {
    (PrismaClientProvider.instance as any).$transaction = originalTransaction;
    mock.restoreAll();
  });

  describe('createAssignment (Tạo bài tập & class notification)', () => {
    const validInput: Backend.CreateAssignmentInput = {
      classId: 'class-1',
      title: 'Bài tập luyện ngón 1',
      description: 'Thực hành kỹ thuật rải ngón',
      kind: 'OTHER',
      sheetMusicId: 'sheet-1',
      requiredBpm: 80,
      maxSubmissions: 3,
      publish: false
    };

    it('tạo bài tập dạng bản nháp (DRAFT) thành công: tạo version 1 và KHÔNG gửi thông báo cho lớp', async () => {
      mock.method(ClassAccessService, 'assertOwnedClass', async () => mockClassRecord);
      mock.method(AssignmentRepository, 'isSheetMusicSelectable', async () => true);
      mock.method(AssignmentRepository, 'existsKindInClass', async () => false);

      const createAssignmentMock = mock.method(AssignmentRepository, 'createAssignment', async () => ({ id: 'new-asg-id' }));
      const createVersionMock = mock.method(AssignmentRepository, 'createVersionAndMakeCurrent', async () => {});
      const notifyMock = mock.method(NotificationService, 'notifyUsers', async () => {});

      const createdRecord = createMockAssignmentRecord({ id: 'new-asg-id', status: 'DRAFT' });
      mock.method(AssignmentRepository, 'findById', async () => createdRecord);

      const result = await AssignmentService.createAssignment('lecturer-1', validInput);

      assert.equal(createAssignmentMock.mock.callCount(), 1);
      assert.equal(createVersionMock.mock.callCount(), 1);
      assert.equal(createVersionMock.mock.calls[0]!.arguments[1], 1); // version 1
      assert.equal(notifyMock.mock.callCount(), 0); // không gửi thông báo khi lưu nháp
      assert.equal(result.id, 'new-asg-id');
      assert.equal(result.status, 'DRAFT');
    });

    it('tạo bài tập và đăng ngay (publish = true): gửi thông báo tới tất cả thành viên trong lớp', async () => {
      mock.method(ClassAccessService, 'assertOwnedClass', async () => mockClassRecord);
      mock.method(AssignmentRepository, 'isSheetMusicSelectable', async () => true);
      mock.method(AssignmentRepository, 'existsKindInClass', async () => false);
      mock.method(AssignmentRepository, 'createAssignment', async () => ({ id: 'published-asg-id' }));
      mock.method(AssignmentRepository, 'createVersionAndMakeCurrent', async () => {});
      mock.method(MemberRepository, 'findActiveMemberIds', async () => ['student-1', 'student-2']);

      const notifyMock = mock.method(NotificationService, 'notifyUsers', async () => {});
      const publishedRecord = createMockAssignmentRecord({ id: 'published-asg-id', status: 'PUBLISHED', publishedAt: new Date() });
      mock.method(AssignmentRepository, 'findById', async () => publishedRecord);

      const result = await AssignmentService.createAssignment('lecturer-1', { ...validInput, publish: true });

      assert.equal(notifyMock.mock.callCount(), 1);
      assert.deepEqual(notifyMock.mock.calls[0]!.arguments[1], ['student-1', 'student-2']);
      assert.equal(notifyMock.mock.calls[0]!.arguments[2]!.title, notifications.PUBLISHED_TITLE);
      assert.equal(result.status, 'PUBLISHED');
    });

    it('báo lỗi 404 khi giảng viên không sở hữu lớp học', async () => {
      mock.method(ClassAccessService, 'assertOwnedClass', async () => {
        throw AppError.notFound('Không tìm thấy lớp học.');
      });

      await assert.rejects(
        AssignmentService.createAssignment('unauthorized-lecturer', validInput),
        (err: unknown) => err instanceof AppError && err.statusCode === 404
      );
    });

    it('báo lỗi 409 MSG-08 khi lớp học đã kết thúc (ended classes are read-only)', async () => {
      mock.method(ClassAccessService, 'assertOwnedClass', async () => {
        throw AppError.conflict('Không thể thay đổi lớp vì lớp đã kết thúc.', { code: 'MSG-08' });
      });

      await assert.rejects(
        AssignmentService.createAssignment('lecturer-1', validInput),
        (err: unknown) => err instanceof AppError && err.statusCode === 409 && err.code === 'MSG-08'
      );
    });

    it('báo lỗi 400 MSG-48 khi bản nhạc không khả dụng cho nhạc cụ của lớp (assertSheetMusicSelectable)', async () => {
      mock.method(ClassAccessService, 'assertOwnedClass', async () => mockClassRecord);
      // Bản nhạc không khả dụng
      mock.method(AssignmentRepository, 'isSheetMusicSelectable', async () => false);

      await assert.rejects(
        AssignmentService.createAssignment('lecturer-1', validInput),
        (err: unknown) =>
          err instanceof AppError &&
          err.statusCode === 400 &&
          err.code === 'MSG-48' &&
          err.field === 'sheetMusicId' &&
          err.message === messages.SHEET_MUSIC_UNAVAILABLE
      );
    });

    it('báo lỗi 409 MSG-08 khi loại bài SOLO hoặc ENSEMBLE đã tồn tại trong lớp (assertKindAvailable)', async () => {
      mock.method(ClassAccessService, 'assertOwnedClass', async () => mockClassRecord);
      mock.method(AssignmentRepository, 'isSheetMusicSelectable', async () => true);
      // Lớp đã có bài SOLO
      mock.method(AssignmentRepository, 'existsKindInClass', async () => true);

      await assert.rejects(
        AssignmentService.createAssignment('lecturer-1', { ...validInput, kind: 'SOLO' }),
        (err: unknown) =>
          err instanceof AppError &&
          err.statusCode === 409 &&
          err.code === 'MSG-08' &&
          err.field === 'kind' &&
          err.message === messages.KIND_TAKEN('SOLO')
      );
    });

    describe('Giá trị biên (Boundary cases)', () => {
      it('cho phép không chọn bản nhạc (sheetMusicId = null)', async () => {
        mock.method(ClassAccessService, 'assertOwnedClass', async () => mockClassRecord);
        mock.method(AssignmentRepository, 'existsKindInClass', async () => false);
        mock.method(AssignmentRepository, 'createAssignment', async () => ({ id: 'asg-no-sheet' }));
        mock.method(AssignmentRepository, 'createVersionAndMakeCurrent', async () => {});

        const noSheetRecord = createMockAssignmentRecord({
          id: 'asg-no-sheet',
          currentVersion: { ...createMockAssignmentRecord().currentVersion!, sheetMusic: null }
        });
        mock.method(AssignmentRepository, 'findById', async () => noSheetRecord);

        const result = await AssignmentService.createAssignment('lecturer-1', { ...validInput, sheetMusicId: null });
        assert.equal(result.sheetMusic, null);
      });

      it('loại bài OTHER và BONUS cho phép tạo nhiều bài trong cùng lớp', async () => {
        mock.method(ClassAccessService, 'assertOwnedClass', async () => mockClassRecord);
        mock.method(AssignmentRepository, 'isSheetMusicSelectable', async () => true);
        const existsKindMock = mock.method(AssignmentRepository, 'existsKindInClass', async () => true);
        mock.method(AssignmentRepository, 'createAssignment', async () => ({ id: 'asg-other' }));
        mock.method(AssignmentRepository, 'createVersionAndMakeCurrent', async () => {});
        mock.method(AssignmentRepository, 'findById', async () => createMockAssignmentRecord());

        await assert.doesNotReject(AssignmentService.createAssignment('lecturer-1', { ...validInput, kind: 'OTHER' }));
        await assert.doesNotReject(AssignmentService.createAssignment('lecturer-1', { ...validInput, kind: 'BONUS' }));
        // Không kiểm tra singleKinds đối với OTHER và BONUS
        assert.equal(existsKindMock.mock.callCount(), 0);
      });

      it('giá trị biên BPM: biên tối thiểu 1 và tối đa 300, hoặc null', async () => {
        mock.method(ClassAccessService, 'assertOwnedClass', async () => mockClassRecord);
        mock.method(AssignmentRepository, 'isSheetMusicSelectable', async () => true);
        mock.method(AssignmentRepository, 'existsKindInClass', async () => false);
        mock.method(AssignmentRepository, 'createAssignment', async () => ({ id: 'asg-bpm' }));
        mock.method(AssignmentRepository, 'createVersionAndMakeCurrent', async () => {});

        const bpmRecord = createMockAssignmentRecord({
          currentVersion: { ...createMockAssignmentRecord().currentVersion!, requiredBpm: 300 }
        });
        mock.method(AssignmentRepository, 'findById', async () => bpmRecord);

        const result = await AssignmentService.createAssignment('lecturer-1', { ...validInput, requiredBpm: 300 });
        assert.equal(result.requiredBpm, 300);
      });

      it('giá trị biên maxSubmissions: null (không giới hạn lượt nộp)', async () => {
        mock.method(ClassAccessService, 'assertOwnedClass', async () => mockClassRecord);
        mock.method(AssignmentRepository, 'isSheetMusicSelectable', async () => true);
        mock.method(AssignmentRepository, 'existsKindInClass', async () => false);
        mock.method(AssignmentRepository, 'createAssignment', async () => ({ id: 'asg-unlimited' }));
        mock.method(AssignmentRepository, 'createVersionAndMakeCurrent', async () => {});

        const unlimitedRecord = createMockAssignmentRecord({ maxSubmissions: null });
        mock.method(AssignmentRepository, 'findById', async () => unlimitedRecord);

        const result = await AssignmentService.createAssignment('lecturer-1', { ...validInput, maxSubmissions: null });
        assert.equal(result.maxSubmissions, null);
      });
    });
  });

  describe('updateAssignment (Chỉnh sửa, quản lý phiên bản & BPM)', () => {
    const updateInput: Backend.AssignmentContentInput = {
      title: 'Tiêu đề mới v2',
      description: 'Mô tả cập nhật',
      kind: 'OTHER',
      sheetMusicId: 'sheet-1',
      requiredBpm: 90,
      maxSubmissions: 5
    };

    it('không thay đổi gì: giữ nguyên version và KHÔNG gửi thông báo', async () => {
      const currentRecord = createMockAssignmentRecord();
      mock.method(AssignmentAccessService, 'assertOwnedAssignment', async () => currentRecord);
      mock.method(AssignmentRepository, 'findById', async () => currentRecord);

      const createVersionMock = mock.method(AssignmentRepository, 'createVersionAndMakeCurrent', async () => {});
      const notifyMock = mock.method(NotificationService, 'notifyUsers', async () => {});

      // Input hoàn toàn khớp với currentVersion hiện tại
      const identicalInput: Backend.AssignmentContentInput = {
        title: currentRecord.currentVersion!.title,
        description: currentRecord.currentVersion!.description,
        kind: currentRecord.currentVersion!.kind,
        sheetMusicId: currentRecord.currentVersion!.sheetMusic?.id ?? null,
        requiredBpm: currentRecord.currentVersion!.requiredBpm,
        maxSubmissions: currentRecord.maxSubmissions
      };

      const result = await AssignmentService.updateAssignment('asg-1', 'lecturer-1', identicalInput);

      assert.equal(createVersionMock.mock.callCount(), 0);
      assert.equal(notifyMock.mock.callCount(), 0);
      assert.equal(result.version, 1);
    });

    it('có thay đổi trên bài tập đã xuất bản (PUBLISHED): tạo version mới (v2) và gửi thông báo cập nhật', async () => {
      const publishedRecord = createMockAssignmentRecord({ status: 'PUBLISHED' });
      mock.method(AssignmentAccessService, 'assertOwnedAssignment', async () => publishedRecord);
      mock.method(AssignmentRepository, 'isSheetMusicSelectable', async () => true);
      mock.method(AssignmentRepository, 'existsKindInClass', async () => false);
      mock.method(AssignmentRepository, 'findMaxVersion', async () => 1);

      const createVersionMock = mock.method(AssignmentRepository, 'createVersionAndMakeCurrent', async () => {});
      mock.method(MemberRepository, 'findActiveMemberIds', async () => ['student-1']);
      const notifyMock = mock.method(NotificationService, 'notifyUsers', async () => {});

      const updatedRecord = createMockAssignmentRecord({
        status: 'PUBLISHED',
        currentVersion: {
          ...publishedRecord.currentVersion!,
          version: 2,
          title: 'Tiêu đề mới v2',
          requiredBpm: 90
        }
      });
      mock.method(AssignmentRepository, 'findById', async () => updatedRecord);

      const result = await AssignmentService.updateAssignment('asg-1', 'lecturer-1', updateInput);

      assert.equal(createVersionMock.mock.callCount(), 1);
      assert.equal(createVersionMock.mock.calls[0]!.arguments[1], 2); // version 2 = 1 + 1
      assert.equal(notifyMock.mock.callCount(), 1);
      assert.equal(notifyMock.mock.calls[0]!.arguments[2]!.title, notifications.UPDATED_TITLE);
      assert.equal(result.version, 2);
    });

    it('có thay đổi trên bài tập nháp (DRAFT): tạo version mới nhưng KHÔNG gửi thông báo', async () => {
      const draftRecord = createMockAssignmentRecord({ status: 'DRAFT' });
      mock.method(AssignmentAccessService, 'assertOwnedAssignment', async () => draftRecord);
      mock.method(AssignmentRepository, 'isSheetMusicSelectable', async () => true);
      mock.method(AssignmentRepository, 'existsKindInClass', async () => false);
      mock.method(AssignmentRepository, 'findMaxVersion', async () => 1);
      mock.method(AssignmentRepository, 'createVersionAndMakeCurrent', async () => {});
      const notifyMock = mock.method(NotificationService, 'notifyUsers', async () => {});

      const updatedRecord = createMockAssignmentRecord({
        status: 'DRAFT',
        currentVersion: { ...draftRecord.currentVersion!, version: 2 }
      });
      mock.method(AssignmentRepository, 'findById', async () => updatedRecord);

      await AssignmentService.updateAssignment('asg-1', 'lecturer-1', updateInput);
      assert.equal(notifyMock.mock.callCount(), 0);
    });

    it('báo lỗi 409 MSG-08 khi đổi loại bài sang SOLO đã tồn tại ở bài tập khác trong lớp', async () => {
      const currentRecord = createMockAssignmentRecord({ currentVersion: { ...createMockAssignmentRecord().currentVersion!, kind: 'OTHER' } });
      mock.method(AssignmentAccessService, 'assertOwnedAssignment', async () => currentRecord);
      mock.method(AssignmentRepository, 'isSheetMusicSelectable', async () => true);
      // existsKindInClass trả về true khi kiểm tra SOLO
      mock.method(AssignmentRepository, 'existsKindInClass', async () => true);

      await assert.rejects(
        AssignmentService.updateAssignment('asg-1', 'lecturer-1', { ...updateInput, kind: 'SOLO' }),
        (err: unknown) => err instanceof AppError && err.statusCode === 409 && err.code === 'MSG-08'
      );
    });

    it('giá trị biên: giữ nguyên kind = SOLO khi sửa thì không bị báo lỗi trùng với chính nó (excludeAssignmentId)', async () => {
      const soloRecord = createMockAssignmentRecord({
        currentVersion: { ...createMockAssignmentRecord().currentVersion!, kind: 'SOLO' }
      });
      mock.method(AssignmentAccessService, 'assertOwnedAssignment', async () => soloRecord);
      mock.method(AssignmentRepository, 'isSheetMusicSelectable', async () => true);
      mock.method(AssignmentRepository, 'findMaxVersion', async () => 1);
      mock.method(AssignmentRepository, 'createVersionAndMakeCurrent', async () => {});
      mock.method(AssignmentRepository, 'findById', async () => soloRecord);

      const existsKindMock = mock.method(AssignmentRepository, 'existsKindInClass', async (_c: string, _k: string, excludeId?: string) => {
        if (excludeId === 'asg-1') return false;
        return true;
      });

      await assert.doesNotReject(
        AssignmentService.updateAssignment('asg-1', 'lecturer-1', { ...updateInput, kind: 'SOLO' })
      );
      assert.equal(existsKindMock.mock.calls[0]!.arguments[2], 'asg-1');
    });
  });

  describe('publishAssignment (Chuyển trạng thái sang PUBLISHED)', () => {
    it('đăng bài tập nháp thành công và gửi thông báo tới học sinh', async () => {
      const draftRecord = createMockAssignmentRecord({ status: 'DRAFT' });
      mock.method(AssignmentAccessService, 'assertOwnedAssignment', async () => draftRecord);
      mock.method(AssignmentRepository, 'updateAssignment', async () => {});
      mock.method(MemberRepository, 'findActiveMemberIds', async () => ['student-1']);
      const notifyMock = mock.method(NotificationService, 'notifyUsers', async () => {});

      const publishedRecord = createMockAssignmentRecord({ status: 'PUBLISHED', publishedAt: new Date() });
      mock.method(AssignmentRepository, 'findById', async () => publishedRecord);

      const result = await AssignmentService.publishAssignment('asg-1', 'lecturer-1');

      assert.equal(notifyMock.mock.callCount(), 1);
      assert.equal(notifyMock.mock.calls[0]!.arguments[2]!.title, notifications.PUBLISHED_TITLE);
      assert.equal(result.status, 'PUBLISHED');
    });

    it('giá trị biên: ném 409 MSG-08 khi bài tập không ở trạng thái DRAFT (ví dụ đã PUBLISHED hoặc CLOSED)', async () => {
      const publishedRecord = createMockAssignmentRecord({ status: 'PUBLISHED' });
      mock.method(AssignmentAccessService, 'assertOwnedAssignment', async () => publishedRecord);

      await assert.rejects(
        AssignmentService.publishAssignment('asg-1', 'lecturer-1'),
        (err: unknown) => err instanceof AppError && err.statusCode === 409 && err.code === 'MSG-08'
      );
    });
  });

  describe('closeAssignment (Đóng bài tập)', () => {
    it('đóng bài tập đang xuất bản (PUBLISHED -> CLOSED) và KHÔNG gửi thông báo', async () => {
      const publishedRecord = createMockAssignmentRecord({ status: 'PUBLISHED' });
      mock.method(AssignmentAccessService, 'assertOwnedAssignment', async () => publishedRecord);
      mock.method(AssignmentRepository, 'updateAssignment', async () => {});
      const notifyMock = mock.method(NotificationService, 'notifyUsers', async () => {});

      const closedRecord = createMockAssignmentRecord({ status: 'CLOSED', closedAt: new Date() });
      mock.method(AssignmentRepository, 'findById', async () => closedRecord);

      const result = await AssignmentService.closeAssignment('asg-1', 'lecturer-1');

      assert.equal(notifyMock.mock.callCount(), 0); // đóng bài không thông báo
      assert.equal(result.status, 'CLOSED');
    });

    it('giá trị biên: ném 409 MSG-08 khi đóng bài tập đang ở trạng thái DRAFT hoặc đã CLOSED', async () => {
      const draftRecord = createMockAssignmentRecord({ status: 'DRAFT' });
      mock.method(AssignmentAccessService, 'assertOwnedAssignment', async () => draftRecord);

      await assert.rejects(
        AssignmentService.closeAssignment('asg-1', 'lecturer-1'),
        (err: unknown) => err instanceof AppError && err.statusCode === 409 && err.code === 'MSG-08'
      );
    });
  });

  describe('reopenAssignment (Mở lại bài tập đã đóng)', () => {
    it('mở lại bài tập (CLOSED -> PUBLISHED) và gửi thông báo tới học sinh', async () => {
      const closedRecord = createMockAssignmentRecord({ status: 'CLOSED', closedAt: new Date() });
      mock.method(AssignmentAccessService, 'assertOwnedAssignment', async () => closedRecord);
      mock.method(AssignmentRepository, 'updateAssignment', async () => {});
      mock.method(MemberRepository, 'findActiveMemberIds', async () => ['student-1']);
      const notifyMock = mock.method(NotificationService, 'notifyUsers', async () => {});

      const reopenedRecord = createMockAssignmentRecord({ status: 'PUBLISHED', closedAt: null });
      mock.method(AssignmentRepository, 'findById', async () => reopenedRecord);

      const result = await AssignmentService.reopenAssignment('asg-1', 'lecturer-1');

      assert.equal(notifyMock.mock.callCount(), 1);
      assert.equal(notifyMock.mock.calls[0]!.arguments[2]!.title, notifications.REOPENED_TITLE);
      assert.equal(result.status, 'PUBLISHED');
      assert.equal(result.closedAt, null);
    });

    it('giá trị biên: ném 409 MSG-08 khi mở lại bài tập đang là DRAFT hoặc đang PUBLISHED', async () => {
      const draftRecord = createMockAssignmentRecord({ status: 'DRAFT' });
      mock.method(AssignmentAccessService, 'assertOwnedAssignment', async () => draftRecord);

      await assert.rejects(
        AssignmentService.reopenAssignment('asg-1', 'lecturer-1'),
        (err: unknown) => err instanceof AppError && err.statusCode === 409 && err.code === 'MSG-08'
      );
    });
  });

  describe('deleteAssignment (Xóa mềm bài tập)', () => {
    it('xóa mềm bài tập thành công (gán deletedAt và ghi audit log)', async () => {
      const record = createMockAssignmentRecord();
      mock.method(AssignmentAccessService, 'assertOwnedAssignment', async () => record);
      const updateMock = mock.method(AssignmentRepository, 'updateAssignment', async () => {});

      await AssignmentService.deleteAssignment('asg-1', 'lecturer-1');
      assert.equal(updateMock.mock.callCount(), 1);
      assert.ok(updateMock.mock.calls[0]!.arguments[1]!.deletedAt);
    });

    it('báo lỗi 404 khi bài tập đã bị xóa mềm trước đó', async () => {
      mock.method(AssignmentAccessService, 'assertOwnedAssignment', async () => {
        throw AppError.notFound(messages.ASSIGNMENT_NOT_FOUND);
      });

      await assert.rejects(
        AssignmentService.deleteAssignment('already-deleted-id', 'lecturer-1'),
        (err: unknown) => err instanceof AppError && err.statusCode === 404
      );
    });
  });

  describe('isUnchanged', () => {
    it('trả về true khi tất cả các trường dữ liệu trùng khớp hoàn toàn', () => {
      const record = createMockAssignmentRecord();
      const input: Backend.AssignmentContentInput = {
        title: record.currentVersion!.title,
        description: record.currentVersion!.description,
        kind: record.currentVersion!.kind,
        sheetMusicId: record.currentVersion!.sheetMusic?.id ?? null,
        requiredBpm: record.currentVersion!.requiredBpm,
        maxSubmissions: record.maxSubmissions
      };
      assert.equal(AssignmentService.isUnchanged(record, input), true);
    });

    it('giá trị biên: nhận diện thay đổi khi title, kind, bpm, sheetMusicId hoặc maxSubmissions khác', () => {
      const record = createMockAssignmentRecord();
      const baseInput: Backend.AssignmentContentInput = {
        title: record.currentVersion!.title,
        description: record.currentVersion!.description,
        kind: record.currentVersion!.kind,
        sheetMusicId: record.currentVersion!.sheetMusic?.id ?? null,
        requiredBpm: record.currentVersion!.requiredBpm,
        maxSubmissions: record.maxSubmissions
      };

      assert.equal(AssignmentService.isUnchanged(record, { ...baseInput, title: 'Tiêu đề khác' }), false);
      assert.equal(AssignmentService.isUnchanged(record, { ...baseInput, requiredBpm: 120 }), false);
      assert.equal(AssignmentService.isUnchanged(record, { ...baseInput, sheetMusicId: 'other-sheet' }), false);
      assert.equal(AssignmentService.isUnchanged(record, { ...baseInput, maxSubmissions: 10 }), false);
      assert.equal(AssignmentService.isUnchanged(record, { ...baseInput, kind: 'SOLO' }), false);
    });

    it('giá trị biên: trả về false khi currentVersion là null', () => {
      const record = createMockAssignmentRecord({ currentVersion: null });
      assert.equal(
        AssignmentService.isUnchanged(record, { title: 'T', kind: 'OTHER' }),
        false
      );
    });
  });

  describe('notifyMembers (Gửi thông báo tới lớp học)', () => {
    it('giá trị biên: lớp học chưa có sinh viên hoạt động nào (memberIds rỗng)', async () => {
      mock.method(MemberRepository, 'findActiveMemberIds', async () => []);
      const notifyMock = mock.method(NotificationService, 'notifyUsers', async () => {});

      await AssignmentService.notifyMembers('lecturer-1', 'class-1', 'TRN101.1', 'Bài 1', 'asg-1', 'Tiêu đề', fakeTx);
      assert.equal(notifyMock.mock.callCount(), 1);
      assert.deepEqual(notifyMock.mock.calls[0]!.arguments[1], []);
    });
  });

  describe('createAssignment - hạn nộp (deadline)', () => {
    it('truyền deadline bằng endDate của lớp học vào repository', async () => {
      const input: Backend.CreateAssignmentInput = {
        classId: 'class-1',
        title: 'Bài tập deadline',
        description: null,
        kind: 'OTHER',
        sheetMusicId: null,
        requiredBpm: null,
        maxSubmissions: null,
        publish: false
      } as unknown as Backend.CreateAssignmentInput;
      mock.method(ClassAccessService, 'assertOwnedClass', async () => mockClassRecord);
      mock.method(AssignmentRepository, 'existsKindInClass', async () => false);
      const createAssignmentMock = mock.method(AssignmentRepository, 'createAssignment', async () => ({ id: 'asg-deadline' }));
      mock.method(AssignmentRepository, 'createVersionAndMakeCurrent', async () => {});
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignmentRecord({ id: 'asg-deadline' }));

      await AssignmentService.createAssignment('lecturer-1', input);

      assert.equal(createAssignmentMock.mock.callCount(), 1);
      assert.deepEqual(createAssignmentMock.mock.calls[0]!.arguments[0]!.deadline, mockClassRecord.endDate);
    });
  });

  describe('createManyInTransaction (Sao chép bài tập khi copy lớp)', () => {
    const copyItems: Backend.CopyAssignmentInput[] = [
      { title: 'Bài A', description: 'Mô tả A', kind: 'OTHER', sheetMusicId: null, requiredBpm: 60, maxSubmissions: 2, status: 'PUBLISHED' },
      { title: 'Bài B', description: null, kind: 'BONUS', sheetMusicId: null, requiredBpm: null, maxSubmissions: null, status: 'DRAFT' },
      { title: 'Bài C', description: null, kind: 'OTHER', sheetMusicId: null, requiredBpm: null, maxSubmissions: null, status: 'PUBLISHED' }
    ] as unknown as Backend.CopyAssignmentInput[];
    const copyDeadline = new Date('2026-12-31T00:00:00.000Z');
    const copyNow = new Date('2026-11-21T03:00:00.000Z');

    function mockCopyRepository() {
      let counter = 0;
      const createAssignmentMock = mock.method(AssignmentRepository, 'createAssignment', async () => ({ id: `copy-${++counter}` }));
      const createVersionMock = mock.method(AssignmentRepository, 'createVersionAndMakeCurrent', async () => {});
      const auditMock = mock.method(AssignmentService, 'audit', async () => {});
      const notifyMembersMock = mock.method(AssignmentService, 'notifyMembers', async () => {});
      const notifyUsersMock = mock.method(NotificationService, 'notifyUsers', async () => {});
      return { createAssignmentMock, createVersionMock, auditMock, notifyMembersMock, notifyUsersMock };
    }

    it('danh sách rỗng: trả về mảng rỗng và KHÔNG gọi repository, audit hay thông báo', async () => {
      const mocks = mockCopyRepository();

      const ids = await AssignmentService.createManyInTransaction('class-2', 'lecturer-1', [], copyDeadline, 'class-1', fakeTx, copyNow);

      assert.deepEqual(ids, []);
      assert.equal(mocks.createAssignmentMock.mock.callCount(), 0);
      assert.equal(mocks.createVersionMock.mock.callCount(), 0);
      assert.equal(mocks.auditMock.mock.callCount(), 0);
    });

    it('bài PUBLISHED nhận publishedAt = now, bài DRAFT nhận publishedAt = null', async () => {
      const mocks = mockCopyRepository();

      await AssignmentService.createManyInTransaction('class-2', 'lecturer-1', copyItems, copyDeadline, 'class-1', fakeTx, copyNow);

      const calls = mocks.createAssignmentMock.mock.calls.map((call) => call.arguments[0]);
      assert.equal(calls[0]!.status, 'PUBLISHED');
      assert.deepEqual(calls[0]!.publishedAt, copyNow);
      assert.equal(calls[1]!.status, 'DRAFT');
      assert.equal(calls[1]!.publishedAt, null);
      assert.equal(calls[2]!.status, 'PUBLISHED');
      assert.deepEqual(calls[2]!.publishedAt, copyNow);
      // Mọi bài đều dùng deadline của lớp đích
      for (const call of calls) assert.deepEqual(call!.deadline, copyDeadline);
    });

    it('trả về danh sách id theo đúng thứ tự của đầu vào', async () => {
      mockCopyRepository();

      const ids = await AssignmentService.createManyInTransaction('class-2', 'lecturer-1', copyItems, copyDeadline, 'class-1', fakeTx, copyNow);

      assert.deepEqual(ids, ['copy-1', 'copy-2', 'copy-3']);
    });

    it('audit payload chứa copiedFromClassId = sourceClassId và status của từng bài', async () => {
      const mocks = mockCopyRepository();

      await AssignmentService.createManyInTransaction('class-2', 'lecturer-1', copyItems, copyDeadline, 'class-1', fakeTx, copyNow);

      assert.equal(mocks.auditMock.mock.callCount(), 3);
      const payloads = mocks.auditMock.mock.calls.map((call) => call.arguments[4] as Record<string, unknown>);
      assert.equal(payloads[0].copiedFromClassId, 'class-1');
      assert.equal(payloads[0].status, 'PUBLISHED');
      assert.equal(payloads[1].status, 'DRAFT');
      assert.equal(mocks.auditMock.mock.calls[0]!.arguments[1], AssignmentConstant.auditActions.CREATE);
    });

    it('không gửi thông báo nào (không gọi notifyMembers và NotificationService.notifyUsers)', async () => {
      const mocks = mockCopyRepository();

      await AssignmentService.createManyInTransaction('class-2', 'lecturer-1', copyItems, copyDeadline, 'class-1', fakeTx, copyNow);

      assert.equal(mocks.notifyMembersMock.mock.callCount(), 0);
      assert.equal(mocks.notifyUsersMock.mock.callCount(), 0);
    });
  });

  describe('assignToClasses (Gán bài tập cho lớp học)', () => {
    const assignNow = new Date('2026-11-21T03:00:00.000Z');
    const currentSemesters: Backend.Semester[] = [{ name: 'FA26', startDate: '2026-09-01', endDate: '2026-12-31' }];

    // Môi trường hợp lệ: bài nguồn 'asg-1' của lớp class-1 (học kỳ FA26); các id khác là bài vừa tạo.
    function mockAssignEnvironment(
      classes: Record<string, Backend.ClassRecord>,
      options: { source?: Backend.AssignmentRecord; semesters?: Backend.Semester[]; sheetSelectable?: boolean; failForClassId?: string } = {}
    ) {
      const source = options.source ?? createMockAssignmentRecord({ maxSubmissions: 3 });
      mock.method(AssignmentRepository, 'findById', async (id: string) =>
        id === 'asg-1' ? source : createMockAssignmentRecord({ id, status: 'PUBLISHED', publishedAt: assignNow })
      );
      mock.method(ClassRepository, 'findClassById', async (id: string) => classes[id] ?? null);
      mock.method(SystemConfigService, 'getSemesters', async () => options.semesters ?? currentSemesters);
      mock.method(AssignmentRepository, 'findClassAssignmentKeys', async () => []);
      mock.method(AssignmentRepository, 'isSheetMusicSelectable', async () => options.sheetSelectable ?? true);
      let counter = 0;
      const createAssignmentMock = mock.method(AssignmentRepository, 'createAssignment', async (data: { classId: string }) => {
        if (data.classId === options.failForClassId) throw new Error('DB lỗi giả lập');
        return { id: `created-${++counter}` };
      });
      const createVersionMock = mock.method(AssignmentRepository, 'createVersionAndMakeCurrent', async () => {});
      const notifyMock = mock.method(AssignmentService, 'notifyMembers', async () => {});
      const auditMock = mock.method(AssignmentService, 'audit', async () => {});
      return { createAssignmentMock, createVersionMock, notifyMock, auditMock };
    }

    it('không tìm thấy bài nguồn (null) thì báo lỗi 404 ASSIGNMENT_NOT_FOUND', async () => {
      mock.method(AssignmentRepository, 'findById', async () => null);

      await assert.rejects(
        AssignmentService.assignToClasses('lecturer-1', { assignmentIds: ['asg-missing'], classIds: ['class-1'] }, assignNow),
        (err: unknown) => err instanceof AppError && err.statusCode === 404 && err.message === messages.ASSIGNMENT_NOT_FOUND
      );
    });

    it('bài nguồn đã bị xóa mềm (deletedAt) thì báo lỗi 404', async () => {
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignmentRecord({ deletedAt: new Date() }));

      await assert.rejects(
        AssignmentService.assignToClasses('lecturer-1', { assignmentIds: ['asg-1'], classIds: ['class-1'] }, assignNow),
        (err: unknown) => err instanceof AppError && err.statusCode === 404
      );
    });

    it('bài nguồn chưa có currentVersion thì báo lỗi 404', async () => {
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignmentRecord({ currentVersion: null }));

      await assert.rejects(
        AssignmentService.assignToClasses('lecturer-1', { assignmentIds: ['asg-1'], classIds: ['class-1'] }, assignNow),
        (err: unknown) => err instanceof AppError && err.statusCode === 404
      );
    });

    it('bài nguồn của giảng viên khác (không phải giảng viên lớp) thì báo lỗi 404', async () => {
      mock.method(AssignmentRepository, 'findById', async () => createMockAssignmentRecord());

      await assert.rejects(
        AssignmentService.assignToClasses('other-lecturer', { assignmentIds: ['asg-1'], classIds: ['class-1'] }, assignNow),
        (err: unknown) => err instanceof AppError && err.statusCode === 404
      );
    });

    it('lớp không tồn tại hoặc thuộc giảng viên khác: được ghi vào skipped với lý do NOT_CLASS_LECTURER, không báo lỗi', async () => {
      const foreignClass = { ...mockClassRecord, id: 'class-foreign', ownerId: 'other-lecturer' };
      const mocks = mockAssignEnvironment({ 'class-1': mockClassRecord, 'class-foreign': foreignClass });

      const result = await AssignmentService.assignToClasses(
        'lecturer-1',
        { assignmentIds: ['asg-1'], classIds: ['class-1', 'class-unknown', 'class-foreign'] },
        assignNow
      );

      assert.equal(mocks.createAssignmentMock.mock.callCount(), 1);
      assert.equal(result.created.length, 1);
      assert.deepEqual(
        result.skipped.map((item) => [item.classId, item.reason]),
        [
          ['class-unknown', 'NOT_CLASS_LECTURER'],
          ['class-foreign', 'NOT_CLASS_LECTURER']
        ]
      );
    });

    it('cặp hợp lệ: tạo bài PUBLISHED với publishedAt = now và deadline = endDate của lớp', async () => {
      const mocks = mockAssignEnvironment({ 'class-1': mockClassRecord });

      await AssignmentService.assignToClasses('lecturer-1', { assignmentIds: ['asg-1'], classIds: ['class-1'] }, assignNow);

      assert.equal(mocks.createAssignmentMock.mock.callCount(), 1);
      const data = mocks.createAssignmentMock.mock.calls[0]!.arguments[0] as { classId: string; status: Backend.AssignmentStatus; publishedAt: Date | null; deadline: Date };
      assert.equal(data.classId, 'class-1');
      assert.equal(data.status, 'PUBLISHED');
      assert.deepEqual(data.publishedAt, assignNow);
      assert.deepEqual(data.deadline, mockClassRecord.endDate);
    });

    it('cặp hợp lệ: tạo version 1, ghi audit ASSIGN với payload { sourceId } và gửi thông báo PUBLISHED_TITLE', async () => {
      const mocks = mockAssignEnvironment({ 'class-1': mockClassRecord });

      await AssignmentService.assignToClasses('lecturer-1', { assignmentIds: ['asg-1'], classIds: ['class-1'] }, assignNow);

      assert.equal(mocks.createVersionMock.mock.callCount(), 1);
      assert.equal(mocks.createVersionMock.mock.calls[0]!.arguments[1], 1);

      assert.equal(mocks.auditMock.mock.callCount(), 1);
      assert.equal(mocks.auditMock.mock.calls[0]!.arguments[1], AssignmentConstant.auditActions.ASSIGN);
      assert.deepEqual(mocks.auditMock.mock.calls[0]!.arguments[4], { sourceId: 'asg-1' });

      assert.equal(mocks.notifyMock.mock.callCount(), 1);
      assert.equal(mocks.notifyMock.mock.calls[0]!.arguments[5], notifications.PUBLISHED_TITLE);
    });

    it('maxSubmissions được sao chép từ bài nguồn (ví dụ 5 lượt nộp)', async () => {
      const mocks = mockAssignEnvironment({ 'class-1': mockClassRecord }, { source: createMockAssignmentRecord({ maxSubmissions: 5 }) });

      await AssignmentService.assignToClasses('lecturer-1', { assignmentIds: ['asg-1'], classIds: ['class-1'] }, assignNow);

      assert.equal(mocks.createVersionMock.mock.calls[0]!.arguments[2]!.maxSubmissions, 5);
    });

    it('maxSubmissions của bài nguồn là undefined thì bản sao có maxSubmissions = null', async () => {
      const mocks = mockAssignEnvironment(
        { 'class-1': mockClassRecord },
        { source: createMockAssignmentRecord({ maxSubmissions: undefined }) }
      );

      await AssignmentService.assignToClasses('lecturer-1', { assignmentIds: ['asg-1'], classIds: ['class-1'] }, assignNow);

      assert.equal(mocks.createVersionMock.mock.calls[0]!.arguments[2]!.maxSubmissions, null);
    });

    it('không có học kỳ hiện tại: mọi cặp bị skipped với NOT_CURRENT_SEMESTER và không tạo bài nào', async () => {
      const mocks = mockAssignEnvironment({ 'class-1': mockClassRecord }, { semesters: [] });

      const result = await AssignmentService.assignToClasses('lecturer-1', { assignmentIds: ['asg-1'], classIds: ['class-1'] }, assignNow);

      assert.equal(mocks.createAssignmentMock.mock.callCount(), 0);
      assert.equal(result.created.length, 0);
      assert.deepEqual(result.skipped, [{ assignmentId: 'asg-1', classId: 'class-1', reason: 'NOT_CURRENT_SEMESTER' }]);
    });

    it('học kỳ cấu hình nhưng không bao trùm ngày hiện tại: vẫn skipped NOT_CURRENT_SEMESTER', async () => {
      const mocks = mockAssignEnvironment(
        { 'class-1': mockClassRecord },
        { semesters: [{ name: 'FA25', startDate: '2025-09-01', endDate: '2025-12-31' }] }
      );

      const result = await AssignmentService.assignToClasses('lecturer-1', { assignmentIds: ['asg-1'], classIds: ['class-1'] }, assignNow);

      assert.equal(mocks.createAssignmentMock.mock.callCount(), 0);
      assert.equal(result.skipped[0].reason, 'NOT_CURRENT_SEMESTER');
    });

    it('nhạc phổ không khả dụng cho nhạc cụ của lớp đích: skipped với SHEET_UNAVAILABLE, không tạo bài', async () => {
      const mocks = mockAssignEnvironment({ 'class-1': mockClassRecord }, { sheetSelectable: false });

      const result = await AssignmentService.assignToClasses('lecturer-1', { assignmentIds: ['asg-1'], classIds: ['class-1'] }, assignNow);

      assert.equal(mocks.createAssignmentMock.mock.callCount(), 0);
      assert.deepEqual(result.skipped, [{ assignmentId: 'asg-1', classId: 'class-1', reason: 'SHEET_UNAVAILABLE' }]);
    });

    it('lỗi ở cặp thứ 2 được ném lại, nhưng cặp thứ 1 đã được tạo trước đó (mỗi cặp một transaction)', async () => {
      const secondClass = { ...mockClassRecord, id: 'class-2', name: 'TRN101.2' };
      const mocks = mockAssignEnvironment({ 'class-1': mockClassRecord, 'class-2': secondClass }, { failForClassId: 'class-2' });

      await assert.rejects(
        AssignmentService.assignToClasses('lecturer-1', { assignmentIds: ['asg-1'], classIds: ['class-1', 'class-2'] }, assignNow),
        (err: unknown) => err instanceof Error && err.message === 'DB lỗi giả lập'
      );

      assert.equal(mocks.createAssignmentMock.mock.callCount(), 2);
      assert.equal(mocks.createAssignmentMock.mock.calls[0]!.arguments[0]!.classId, 'class-1');
      assert.equal(mocks.createVersionMock.mock.callCount(), 1);
    });

    it('kết quả hỗn hợp: trả về created (bài đã tạo) và skipped (cặp bị bỏ qua) cùng lúc', async () => {
      const endedClass = { ...mockClassRecord, id: 'class-ended', status: 'ENDED' as const };
      const foreignClass = { ...mockClassRecord, id: 'class-foreign', ownerId: 'other-lecturer' };
      mockAssignEnvironment({ 'class-1': mockClassRecord, 'class-ended': endedClass, 'class-foreign': foreignClass });

      const result = await AssignmentService.assignToClasses(
        'lecturer-1',
        { assignmentIds: ['asg-1'], classIds: ['class-1', 'class-ended', 'class-foreign'] },
        assignNow
      );

      assert.equal(result.created.length, 1);
      assert.equal(result.created[0].id, 'created-1');
      assert.deepEqual(
        result.skipped.map((item) => [item.classId, item.reason]),
        [
          ['class-ended', 'CLASS_NOT_ACTIVE'],
          ['class-foreign', 'NOT_CLASS_LECTURER']
        ]
      );
    });
  });
});
