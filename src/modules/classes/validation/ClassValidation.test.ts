import assert from 'node:assert/strict';
import { describe, it, test } from 'node:test';
import AssignmentConstant from '../../assignments/constant/AssignmentConstant.ts';
import ClassConstant from '../constant/ClassConstant.ts';
import ClassValidation from './ClassValidation.ts';

const parse = (body: unknown) => ClassValidation.createClassSchema.safeParse({ body, params: {}, query: {} });
const base = { name: 'DNH103.M2.H1', cohort: 'SP27-H1', instrumentId: '6a841ea4-c0cb-4c36-bdcd-bb81bf4b42a8' };
const item = { title: 'Bài 1', kind: 'OTHER', status: 'DRAFT' };

test('createClassSchema defaults assignments to an empty list', () => {
  const result = parse(base);
  assert.equal(result.success, true);
  if (result.success) {
    assert.deepEqual(result.data.body.assignments, []);
  }
});

test('createClassSchema rejects invalid copied assignments', () => {
  assert.equal(parse({ ...base, assignments: [{ title: 'Bài 1', kind: 'SOLO', status: 'CLOSED' }] }).success, false);
  assert.equal(parse({ ...base, assignments: [{ title: '  ', kind: 'OTHER', status: 'DRAFT' }] }).success, false);
});

test('createClassSchema limits copied assignments to 50', () => {
  assert.equal(parse({ ...base, assignments: Array.from({ length: 51 }, () => item) }).success, false);
  assert.equal(parse({ ...base, assignments: Array.from({ length: 50 }, () => item) }).success, true);
});

test('createClassSchema accepts sourceClassId and normalizes optional assignment fields', () => {
  const result = parse({ ...base, sourceClassId: 'seed-class-trd301', assignments: [{ title: 'Bài 1', kind: 'OTHER', status: 'PUBLISHED', requiredBpm: 90 }] });
  assert.equal(result.success, true);
  if (result.success) {
    const [first] = result.data.body.assignments;
    assert.equal(first.description, null);
    assert.equal(first.sheetMusicId, null);
    assert.equal(first.requiredBpm, 90);
  }
});

// ---------------------------------------------------------------------------
// Giá trị biên và giá trị vùng cho toàn bộ schema của module lớp học
// ---------------------------------------------------------------------------
const limits = ClassConstant.limits;
const uuid = '6a841ea4-c0cb-4c36-bdcd-bb81bf4b42a8';
const uuid2 = '0b5fbd4c-7c2e-4f4d-9a39-2d3c6b5c9f10';
const text = (length: number): string => 'a'.repeat(length);
const emailOfLength = (length: number): string => `${text(length - '@b.com'.length)}@b.com`;

const ok = (result: { success: boolean }): boolean => result.success;

describe('createClassSchema: name', () => {
  it('từ chối thiếu, rỗng, chỉ khoảng trắng, sai kiểu', () => {
    assert.equal(ok(parse({ cohort: base.cohort, instrumentId: base.instrumentId })), false);
    assert.equal(ok(parse({ ...base, name: '' })), false);
    assert.equal(ok(parse({ ...base, name: '   \t\n' })), false);
    assert.equal(ok(parse({ ...base, name: 123 })), false);
    assert.equal(ok(parse({ ...base, name: null })), false);
  });

  it('biên dưới: 1 ký tự hợp lệ', () => {
    assert.equal(ok(parse({ ...base, name: 'A' })), true);
  });

  it(`biên trên: đúng ${limits.NAME_MAX} ký tự hợp lệ, ${limits.NAME_MAX + 1} ký tự bị từ chối`, () => {
    assert.equal(ok(parse({ ...base, name: text(limits.NAME_MAX) })), true);
    assert.equal(ok(parse({ ...base, name: text(limits.NAME_MAX + 1) })), false);
  });

  it('trim trước khi đếm độ dài và trả về giá trị đã trim', () => {
    const padded = parse({ ...base, name: `  ${text(limits.NAME_MAX)}  ` });
    assert.equal(padded.success, true);
    if (padded.success) assert.equal(padded.data.body.name, text(limits.NAME_MAX));
  });
});

describe('createClassSchema: cohort', () => {
  it('từ chối thiếu, rỗng, chỉ khoảng trắng', () => {
    assert.equal(ok(parse({ name: base.name, instrumentId: base.instrumentId })), false);
    assert.equal(ok(parse({ ...base, cohort: '' })), false);
    assert.equal(ok(parse({ ...base, cohort: '  ' })), false);
  });

  it(`biên: 1 và ${limits.COHORT_MAX} hợp lệ, ${limits.COHORT_MAX + 1} bị từ chối`, () => {
    assert.equal(ok(parse({ ...base, cohort: 'S' })), true);
    assert.equal(ok(parse({ ...base, cohort: text(limits.COHORT_MAX) })), true);
    assert.equal(ok(parse({ ...base, cohort: text(limits.COHORT_MAX + 1) })), false);
  });
});

describe('createClassSchema: description', () => {
  it('cho phép thiếu, null, chuỗi rỗng', () => {
    assert.equal(ok(parse(base)), true);
    assert.equal(ok(parse({ ...base, description: null })), true);
    assert.equal(ok(parse({ ...base, description: '' })), true);
  });

  it(`biên: ${limits.DESCRIPTION_MAX} hợp lệ, ${limits.DESCRIPTION_MAX + 1} bị từ chối`, () => {
    assert.equal(ok(parse({ ...base, description: text(limits.DESCRIPTION_MAX) })), true);
    assert.equal(ok(parse({ ...base, description: text(limits.DESCRIPTION_MAX + 1) })), false);
  });

  it('khoảng trắng hai đầu không được tính vào độ dài', () => {
    assert.equal(ok(parse({ ...base, description: ` ${text(limits.DESCRIPTION_MAX)} ` })), true);
  });

  it('từ chối kiểu không phải chuỗi', () => {
    assert.equal(ok(parse({ ...base, description: 5 })), false);
  });
});

describe('createClassSchema: instrumentId', () => {
  it('từ chối thiếu, rỗng, không phải uuid', () => {
    assert.equal(ok(parse({ name: base.name, cohort: base.cohort })), false);
    assert.equal(ok(parse({ ...base, instrumentId: '' })), false);
    assert.equal(ok(parse({ ...base, instrumentId: 'not-a-uuid' })), false);
    assert.equal(ok(parse({ ...base, instrumentId: uuid.slice(0, -1) })), false);
    assert.equal(ok(parse({ ...base, instrumentId: `${uuid}0` })), false);
  });
});

describe('createClassSchema: coLecturerIds', () => {
  it('mặc định là mảng rỗng khi không truyền', () => {
    const result = parse(base);
    assert.equal(result.success, true);
    if (result.success) assert.deepEqual(result.data.body.coLecturerIds, []);
  });

  it('chấp nhận mảng rỗng và 1 phần tử', () => {
    assert.equal(ok(parse({ ...base, coLecturerIds: [] })), true);
    assert.equal(ok(parse({ ...base, coLecturerIds: [uuid] })), true);
  });

  it('loại bỏ id trùng nhưng giữ thứ tự xuất hiện đầu tiên', () => {
    const result = parse({ ...base, coLecturerIds: [uuid, uuid2, uuid, uuid2] });
    assert.equal(result.success, true);
    if (result.success) assert.deepEqual(result.data.body.coLecturerIds, [uuid, uuid2]);
  });

  it('từ chối nếu có một phần tử không phải uuid hoặc không phải mảng', () => {
    assert.equal(ok(parse({ ...base, coLecturerIds: [uuid, 'abc'] })), false);
    assert.equal(ok(parse({ ...base, coLecturerIds: uuid })), false);
    assert.equal(ok(parse({ ...base, coLecturerIds: [''] })), false);
  });
});

describe('createClassSchema: sourceClassId', () => {
  it('cho phép thiếu', () => {
    assert.equal(ok(parse(base)), true);
  });

  it('biên: 1 và 64 ký tự hợp lệ; rỗng, chỉ khoảng trắng, 65 ký tự bị từ chối', () => {
    assert.equal(ok(parse({ ...base, sourceClassId: 'c' })), true);
    assert.equal(ok(parse({ ...base, sourceClassId: text(64) })), true);
    assert.equal(ok(parse({ ...base, sourceClassId: '' })), false);
    assert.equal(ok(parse({ ...base, sourceClassId: '   ' })), false);
    assert.equal(ok(parse({ ...base, sourceClassId: text(65) })), false);
  });
});

describe('createClassSchema: assignments (biên số lượng)', () => {
  it('biên: 0 và 1 bài hợp lệ', () => {
    assert.equal(ok(parse({ ...base, assignments: [] })), true);
    assert.equal(ok(parse({ ...base, assignments: [item] })), true);
  });

  it('biên: 49 và 50 hợp lệ, 51 và 100 bị từ chối', () => {
    for (const count of [49, 50]) assert.equal(ok(parse({ ...base, assignments: Array.from({ length: count }, () => item) })), true, `count ${count}`);
    for (const count of [51, 100]) assert.equal(ok(parse({ ...base, assignments: Array.from({ length: count }, () => item) })), false, `count ${count}`);
  });

  it('trả về thông báo quá nhiều bài khi vượt giới hạn', () => {
    const result = parse({ ...base, assignments: Array.from({ length: 51 }, () => item) });
    assert.equal(result.success, false);
    if (!result.success) assert.ok(result.error.issues.some((issue) => issue.message === ClassConstant.messages.COPY_ASSIGNMENTS_TOO_MANY));
  });
});

describe('createClassSchema: assignments (biên từng trường)', () => {
  const withItem = (overrides: Record<string, unknown>) => parse({ ...base, assignments: [{ ...item, ...overrides }] });

  it('status chỉ nhận DRAFT hoặc PUBLISHED', () => {
    assert.equal(ok(withItem({ status: 'DRAFT' })), true);
    assert.equal(ok(withItem({ status: 'PUBLISHED' })), true);
    assert.equal(ok(withItem({ status: 'CLOSED' })), false);
    assert.equal(ok(withItem({ status: 'draft' })), false);
    assert.equal(ok(withItem({ status: undefined })), false);
  });

  it('kind phải thuộc danh sách hợp lệ', () => {
    for (const kind of ['SOLO', 'ENSEMBLE', 'OTHER', 'BONUS']) assert.equal(ok(withItem({ kind })), true, kind);
    assert.equal(ok(withItem({ kind: 'solo' })), false);
    assert.equal(ok(withItem({ kind: '' })), false);
    assert.equal(ok(withItem({ kind: undefined })), false);
  });

  it('requiredBpm: biên min, max và ngoài khoảng', () => {
    assert.equal(ok(withItem({ requiredBpm: AssignmentConstant.limits.BPM_MIN })), true);
    assert.equal(ok(withItem({ requiredBpm: AssignmentConstant.limits.BPM_MAX })), true);
    assert.equal(ok(withItem({ requiredBpm: AssignmentConstant.limits.BPM_MIN - 1 })), false);
    assert.equal(ok(withItem({ requiredBpm: AssignmentConstant.limits.BPM_MAX + 1 })), false);
    assert.equal(ok(withItem({ requiredBpm: 0 })), false);
    assert.equal(ok(withItem({ requiredBpm: -1 })), false);
    assert.equal(ok(withItem({ requiredBpm: 90.5 })), false);
    assert.equal(ok(withItem({ requiredBpm: '90' })), false);
  });

  it('requiredBpm: null hoặc thiếu được chuẩn hóa thành null', () => {
    for (const requiredBpm of [null, undefined]) {
      const result = withItem({ requiredBpm });
      assert.equal(result.success, true);
      if (result.success) assert.equal(result.data.body.assignments[0].requiredBpm, null);
    }
  });

  it('maxSubmissions: biên 0 / 1 / 2147483647 / 2147483648', () => {
    assert.equal(ok(withItem({ maxSubmissions: 0 })), false);
    assert.equal(ok(withItem({ maxSubmissions: 1 })), true);
    assert.equal(ok(withItem({ maxSubmissions: 2147483647 })), true);
    assert.equal(ok(withItem({ maxSubmissions: 2147483648 })), false);
    assert.equal(ok(withItem({ maxSubmissions: 1.5 })), false);
    assert.equal(ok(withItem({ maxSubmissions: null })), true);
  });

  it('title: biên 1 và TITLE_MAX hợp lệ, TITLE_MAX+1 và rỗng bị từ chối', () => {
    const max = AssignmentConstant.limits.TITLE_MAX;
    assert.equal(ok(withItem({ title: 'A' })), true);
    assert.equal(ok(withItem({ title: text(max) })), true);
    assert.equal(ok(withItem({ title: text(max + 1) })), false);
    assert.equal(ok(withItem({ title: '' })), false);
  });

  it('description: biên DESCRIPTION_MAX và chuỗi rỗng thành null', () => {
    const max = AssignmentConstant.limits.DESCRIPTION_MAX;
    assert.equal(ok(withItem({ description: text(max) })), true);
    assert.equal(ok(withItem({ description: text(max + 1) })), false);
    const empty = withItem({ description: '' });
    assert.equal(empty.success, true);
    if (empty.success) assert.equal(empty.data.body.assignments[0].description, null);
  });
});

describe('updateClassSchema', () => {
  const update = (body: unknown, params: unknown = { id: 'class-1' }) => ClassValidation.updateClassSchema.safeParse({ body, params, query: {} });

  it('chấp nhận body rỗng (không đổi gì) và từng trường riêng lẻ', () => {
    assert.equal(ok(update({})), true);
    assert.equal(ok(update({ name: 'X' })), true);
    assert.equal(ok(update({ cohort: 'FA26' })), true);
    assert.equal(ok(update({ instrumentId: uuid })), true);
    assert.equal(ok(update({ description: null })), true);
    assert.equal(ok(update({ description: '' })), true);
  });

  it('name và cohort: rỗng bị từ chối, biên max hợp lệ, max+1 bị từ chối', () => {
    assert.equal(ok(update({ name: '' })), false);
    assert.equal(ok(update({ name: '  ' })), false);
    assert.equal(ok(update({ name: text(limits.NAME_MAX) })), true);
    assert.equal(ok(update({ name: text(limits.NAME_MAX + 1) })), false);
    assert.equal(ok(update({ cohort: '' })), false);
    assert.equal(ok(update({ cohort: text(limits.COHORT_MAX) })), true);
    assert.equal(ok(update({ cohort: text(limits.COHORT_MAX + 1) })), false);
  });

  it('description: biên max và max+1', () => {
    assert.equal(ok(update({ description: text(limits.DESCRIPTION_MAX) })), true);
    assert.equal(ok(update({ description: text(limits.DESCRIPTION_MAX + 1) })), false);
  });

  it('instrumentId sai định dạng bị từ chối', () => {
    assert.equal(ok(update({ instrumentId: 'abc' })), false);
    assert.equal(ok(update({ instrumentId: '' })), false);
  });

  it('params.id: biên 1, 64, rỗng, 65', () => {
    assert.equal(ok(update({}, { id: 'a' })), true);
    assert.equal(ok(update({}, { id: text(64) })), true);
    assert.equal(ok(update({}, { id: '' })), false);
    assert.equal(ok(update({}, { id: text(65) })), false);
    assert.equal(ok(update({}, {})), false);
  });
});

describe('listClassesSchema', () => {
  const list = (query: unknown) => ClassValidation.listClassesSchema.safeParse({ body: undefined, params: {}, query });

  it('áp dụng giá trị mặc định khi query rỗng', () => {
    const result = list({});
    assert.equal(result.success, true);
    if (result.success) {
      assert.equal(result.data.query.page, 1);
      assert.equal(result.data.query.limit, limits.PAGE_SIZE_DEFAULT);
      assert.equal(result.data.query.status, 'ACTIVE');
      assert.equal(result.data.query.q, undefined);
    }
  });

  it('page: biên 1 hợp lệ; 0, -1, số thập phân, chữ bị từ chối; chuỗi số được ép kiểu', () => {
    assert.equal(ok(list({ page: 1 })), true);
    assert.equal(ok(list({ page: '2' })), true);
    assert.equal(ok(list({ page: 0 })), false);
    assert.equal(ok(list({ page: -1 })), false);
    assert.equal(ok(list({ page: 1.5 })), false);
    assert.equal(ok(list({ page: 'abc' })), false);
  });

  it(`limit: biên 1 và ${limits.PAGE_SIZE_MAX} hợp lệ; 0 và ${limits.PAGE_SIZE_MAX + 1} bị từ chối`, () => {
    assert.equal(ok(list({ limit: 1 })), true);
    assert.equal(ok(list({ limit: limits.PAGE_SIZE_MAX })), true);
    assert.equal(ok(list({ limit: 0 })), false);
    assert.equal(ok(list({ limit: limits.PAGE_SIZE_MAX + 1 })), false);
    assert.equal(ok(list({ limit: -5 })), false);
  });

  it('status: chỉ nhận ACTIVE, ENDED, ALL', () => {
    for (const status of ['ACTIVE', 'ENDED', 'ALL']) assert.equal(ok(list({ status })), true, status);
    assert.equal(ok(list({ status: 'active' })), false);
    assert.equal(ok(list({ status: 'DRAFT' })), false);
    assert.equal(ok(list({ status: '' })), false);
  });

  it(`q: biên ${limits.SEARCH_MAX} hợp lệ, ${limits.SEARCH_MAX + 1} bị từ chối; rỗng hoặc khoảng trắng thành undefined`, () => {
    assert.equal(ok(list({ q: text(limits.SEARCH_MAX) })), true);
    assert.equal(ok(list({ q: text(limits.SEARCH_MAX + 1) })), false);
    for (const q of ['', '   ']) {
      const result = list({ q });
      assert.equal(result.success, true);
      if (result.success) assert.equal(result.data.query.q, undefined);
    }
  });

  it('cohort: biên max, max+1; rỗng thành undefined', () => {
    assert.equal(ok(list({ cohort: text(limits.COHORT_MAX) })), true);
    assert.equal(ok(list({ cohort: text(limits.COHORT_MAX + 1) })), false);
    const result = list({ cohort: '' });
    assert.equal(result.success, true);
    if (result.success) assert.equal(result.data.query.cohort, undefined);
  });

  it('instrumentId phải là uuid nếu có', () => {
    assert.equal(ok(list({ instrumentId: uuid })), true);
    assert.equal(ok(list({ instrumentId: 'abc' })), false);
  });
});

describe('listMembersSchema', () => {
  const list = (query: unknown, params: unknown = { id: 'class-1' }) => ClassValidation.listMembersSchema.safeParse({ body: undefined, params, query });

  it('mặc định accountStatus = ALL, page = 1, limit = mặc định', () => {
    const result = list({});
    assert.equal(result.success, true);
    if (result.success) {
      assert.equal(result.data.query.accountStatus, 'ALL');
      assert.equal(result.data.query.page, 1);
      assert.equal(result.data.query.limit, limits.PAGE_SIZE_DEFAULT);
    }
  });

  it('accountStatus chỉ nhận ALL, ACTIVE, PENDING', () => {
    for (const accountStatus of ['ALL', 'ACTIVE', 'PENDING']) assert.equal(ok(list({ accountStatus })), true, accountStatus);
    assert.equal(ok(list({ accountStatus: 'LOCKED' })), false);
    assert.equal(ok(list({ accountStatus: 'pending' })), false);
  });

  it('phân trang và q có cùng biên với danh sách lớp', () => {
    assert.equal(ok(list({ page: 0 })), false);
    assert.equal(ok(list({ limit: limits.PAGE_SIZE_MAX })), true);
    assert.equal(ok(list({ limit: limits.PAGE_SIZE_MAX + 1 })), false);
    assert.equal(ok(list({ q: text(limits.SEARCH_MAX + 1) })), false);
  });

  it('params.id rỗng hoặc dài hơn 64 ký tự bị từ chối', () => {
    assert.equal(ok(list({}, { id: '' })), false);
    assert.equal(ok(list({}, { id: text(65) })), false);
  });
});

describe('addMemberSchema', () => {
  const member = { studentCode: 'SE171234', fullName: 'Nguyễn Văn A', email: 'a@fpt.edu.vn' };
  const add = (body: unknown) => ClassValidation.addMemberSchema.safeParse({ body, params: { id: 'class-1' }, query: {} });

  it('chấp nhận dữ liệu hợp lệ', () => {
    assert.equal(ok(add(member)), true);
  });

  it('từ chối thiếu từng trường bắt buộc, rỗng hoặc chỉ khoảng trắng', () => {
    for (const field of ['studentCode', 'fullName', 'email'] as const) {
      const { [field]: _removed, ...rest } = member;
      assert.equal(ok(add(rest)), false, `thiếu ${field}`);
      assert.equal(ok(add({ ...member, [field]: '' })), false, `rỗng ${field}`);
      assert.equal(ok(add({ ...member, [field]: '   ' })), false, `khoảng trắng ${field}`);
    }
  });

  it(`studentCode: ${limits.STUDENT_CODE_MAX} hợp lệ, ${limits.STUDENT_CODE_MAX + 1} bị từ chối`, () => {
    assert.equal(ok(add({ ...member, studentCode: text(limits.STUDENT_CODE_MAX) })), true);
    assert.equal(ok(add({ ...member, studentCode: text(limits.STUDENT_CODE_MAX + 1) })), false);
  });

  it(`fullName: ${limits.FULL_NAME_MAX} hợp lệ, ${limits.FULL_NAME_MAX + 1} bị từ chối`, () => {
    assert.equal(ok(add({ ...member, fullName: text(limits.FULL_NAME_MAX) })), true);
    assert.equal(ok(add({ ...member, fullName: text(limits.FULL_NAME_MAX + 1) })), false);
  });

  it(`email: ${limits.EMAIL_MAX} ký tự hợp lệ, ${limits.EMAIL_MAX + 1} ký tự bị từ chối`, () => {
    assert.equal(ok(add({ ...member, email: emailOfLength(limits.EMAIL_MAX) })), true);
    assert.equal(ok(add({ ...member, email: emailOfLength(limits.EMAIL_MAX + 1) })), false);
  });

  it('email: định dạng sai bị từ chối, định dạng tối thiểu hợp lệ được chấp nhận', () => {
    for (const email of ['abc', 'a@', '@b.com', 'a@b', 'a b@c.com', 'a@@b.com', 'a@b..com']) {
      assert.equal(ok(add({ ...member, email })), false, email);
    }
    assert.equal(ok(add({ ...member, email: 'a@b.co' })), true);
    assert.equal(ok(add({ ...member, email: 'a.b+tag@sub.fpt.edu.vn' })), true);
  });

  it('trim các trường trước khi kiểm tra', () => {
    const result = add({ studentCode: '  SE1  ', fullName: '  A  ', email: '  a@fpt.edu.vn  ' });
    assert.equal(result.success, true);
    if (result.success) assert.deepEqual(result.data.body, { studentCode: 'SE1', fullName: 'A', email: 'a@fpt.edu.vn' });
  });
});

describe('lookupMemberSchema và lookupLecturersSchema', () => {
  const lookupMember = (email: unknown) => ClassValidation.lookupMemberSchema.safeParse({ body: undefined, params: { id: 'class-1' }, query: { email } });
  const lookupLecturer = (email: unknown) => ClassValidation.lookupLecturersSchema.safeParse({ body: undefined, params: {}, query: { email } });

  it('lookupMember: email rỗng, thiếu, sai định dạng bị từ chối', () => {
    assert.equal(ok(lookupMember('')), false);
    assert.equal(ok(lookupMember(undefined)), false);
    assert.equal(ok(lookupMember('abc')), false);
    assert.equal(ok(lookupMember('a@fpt.edu.vn')), true);
  });

  it('lookupMember: biên độ dài email', () => {
    assert.equal(ok(lookupMember(emailOfLength(limits.EMAIL_MAX))), true);
    assert.equal(ok(lookupMember(emailOfLength(limits.EMAIL_MAX + 1))), false);
  });

  it('lookupLecturers: cho phép tìm một phần email nhưng không rỗng; biên độ dài', () => {
    assert.equal(ok(lookupLecturer('a')), true);
    assert.equal(ok(lookupLecturer('')), false);
    assert.equal(ok(lookupLecturer('   ')), false);
    assert.equal(ok(lookupLecturer(undefined)), false);
    assert.equal(ok(lookupLecturer(text(limits.EMAIL_MAX))), true);
    assert.equal(ok(lookupLecturer(text(limits.EMAIL_MAX + 1))), false);
  });
});

describe('schema tham số đường dẫn', () => {
  it('classIdSchema: id biên 1, 64 hợp lệ; rỗng, 65 bị từ chối', () => {
    const parseId = (id: string) => ClassValidation.classIdSchema.safeParse({ body: undefined, params: { id }, query: {} });
    assert.equal(ok(parseId('a')), true);
    assert.equal(ok(parseId(text(64))), true);
    assert.equal(ok(parseId('')), false);
    assert.equal(ok(parseId(text(65))), false);
  });

  it('memberParamsSchema: studentId phải là uuid', () => {
    const parseParams = (studentId: string) => ClassValidation.memberParamsSchema.safeParse({ body: undefined, params: { id: 'c', studentId }, query: {} });
    assert.equal(ok(parseParams(uuid)), true);
    assert.equal(ok(parseParams('abc')), false);
    assert.equal(ok(parseParams('')), false);
  });

  it('lecturerParamsSchema: lecturerId phải là uuid', () => {
    const parseParams = (lecturerId: string) => ClassValidation.lecturerParamsSchema.safeParse({ body: undefined, params: { id: 'c', lecturerId }, query: {} });
    assert.equal(ok(parseParams(uuid)), true);
    assert.equal(ok(parseParams('abc')), false);
  });

  it('importLogParamsSchema: logId phải là uuid', () => {
    const parseParams = (logId: string) => ClassValidation.importLogParamsSchema.safeParse({ body: undefined, params: { id: 'c', logId }, query: {} });
    assert.equal(ok(parseParams(uuid)), true);
    assert.equal(ok(parseParams('abc')), false);
  });

  it('addLecturerSchema: lecturerId phải là uuid', () => {
    const add = (lecturerId: unknown) => ClassValidation.addLecturerSchema.safeParse({ body: { lecturerId }, params: { id: 'c' }, query: {} });
    assert.equal(ok(add(uuid)), true);
    assert.equal(ok(add('abc')), false);
    assert.equal(ok(add(undefined)), false);
  });
});
