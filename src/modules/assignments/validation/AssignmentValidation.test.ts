import assert from 'node:assert/strict';
import { describe, it, test } from 'node:test';
import AssignmentValidation from './AssignmentValidation.ts';
import ClassValidation from '../../classes/validation/ClassValidation.ts';

test('review accepts existing readable seed IDs while rejecting blank IDs', () => {
  assert.equal(AssignmentValidation.listSchema.safeParse({ body: undefined, params: {}, query: { classId: 'seed-class-trd301', limit: '100' } }).success, true);
  assert.equal(AssignmentValidation.idSchema.safeParse({ body: undefined, params: { id: 'seed-asg-bonus' }, query: {} }).success, true);
  assert.equal(ClassValidation.memberParamsSchema.safeParse({ body: undefined, params: { id: 'seed-class-trd301', studentId: '6a841ea4-c0cb-4c36-bdcd-bb81bf4b42a8' }, query: {} }).success, true);
  assert.equal(AssignmentValidation.listSchema.safeParse({ body: undefined, params: {}, query: { classId: ' ' } }).success, false);
});

test('assignSchema validates the bulk assign body and removes duplicate ids', () => {
  const parse = (body: unknown) => AssignmentValidation.assignSchema.safeParse({ body, params: {}, query: {} });
  assert.equal(parse({ assignmentIds: [], classIds: ['c1'] }).success, false);
  assert.equal(parse({ assignmentIds: ['a1'], classIds: [] }).success, false);
  assert.equal(parse({ assignmentIds: ['a1'], classIds: Array.from({ length: 51 }, (_, index) => `c${index}`) }).success, false);
  assert.equal(parse({ assignmentIds: [1], classIds: ['c1'] }).success, false);
  const result = parse({ assignmentIds: ['a1', 'a1', 'a2'], classIds: ['c1', 'c1'] });
  assert.equal(result.success, true);
  if (result.success) {
    assert.deepEqual(result.data.body, { assignmentIds: ['a1', 'a2'], classIds: ['c1'] });
  }
});

test('sheetMusicSchema requires exactly one of classId or instrumentId', () => {
  const parse = (query: unknown) => AssignmentValidation.sheetMusicSchema.safeParse({ body: undefined, params: {}, query });
  const instrumentId = '6a841ea4-c0cb-4c36-bdcd-bb81bf4b42a8';
  assert.equal(parse({}).success, false);
  assert.equal(parse({ classId: 'c1', instrumentId }).success, false);
  assert.equal(parse({ classId: 'c1' }).success, true);
  assert.equal(parse({ instrumentId }).success, true);
  assert.equal(parse({ instrumentId: 'abc' }).success, false);
});

test('giới hạn bài tập có thể bỏ trống/null hoặc là số nguyên dương', () => { const limit = AssignmentValidation.contentShape.maxSubmissions; for (const value of [undefined, null, 1, 3, 10]) assert.equal(limit.safeParse(value).success, true); for (const value of [0, -1, 1.5]) assert.equal(limit.safeParse(value).success, false); });

const VALID_UUID = '6a841ea4-c0cb-4c36-bdcd-bb81bf4b42a8';
const repeatChar = (char: string, length: number): string => char.repeat(length);

const createBody = (overrides: Record<string, unknown> = {}) => ({ classId: 'c1', title: 'Bài 1', kind: 'SOLO', ...overrides });
const parseCreate = (overrides: Record<string, unknown> = {}) =>
  AssignmentValidation.createSchema.safeParse({ body: createBody(overrides), params: {}, query: {} });
const parseUpdate = (bodyOverrides: Record<string, unknown> = {}, id: string = 'a1') =>
  AssignmentValidation.updateSchema.safeParse({ body: { title: 'Bài 1', kind: 'SOLO', ...bodyOverrides }, params: { id }, query: {} });
const parseList = (query: Record<string, unknown>) => AssignmentValidation.listSchema.safeParse({ body: undefined, params: {}, query });

describe('createSchema giá trị biên', () => {
  describe('tiêu đề (title)', () => {
    it('từ chối tiêu đề rỗng hoặc chỉ có khoảng trắng', () => {
      assert.equal(parseCreate({ title: '' }).success, false);
      assert.equal(parseCreate({ title: '   ' }).success, false);
    });

    it('chấp nhận tiêu đề 1 ký tự và đúng 200 ký tự', () => {
      assert.equal(parseCreate({ title: 'a' }).success, true);
      assert.equal(parseCreate({ title: repeatChar('a', 200) }).success, true);
    });

    it('từ chối tiêu đề 201 ký tự', () => {
      assert.equal(parseCreate({ title: repeatChar('a', 201) }).success, false);
    });

    it('cắt khoảng trắng đầu cuối của tiêu đề', () => {
      const result = parseCreate({ title: '  Bài tập  ' });
      assert.equal(result.success, true);
      if (result.success) assert.equal(result.data.body.title, 'Bài tập');
    });

    it('tiêu đề 200 ký tự sau khi cắt khoảng trắng vẫn hợp lệ', () => {
      assert.equal(parseCreate({ title: `  ${repeatChar('a', 200)}  ` }).success, true);
    });
  });

  describe('mô tả (description)', () => {
    it('chấp nhận mô tả đúng 1000 ký tự và từ chối 1001 ký tự', () => {
      assert.equal(parseCreate({ description: repeatChar('b', 1000) }).success, true);
      assert.equal(parseCreate({ description: repeatChar('b', 1001) }).success, false);
    });

    it('chuyển mô tả rỗng hoặc chỉ có khoảng trắng thành null', () => {
      for (const description of ['', '   ', null, undefined]) {
        const result = parseCreate({ description });
        assert.equal(result.success, true);
        if (result.success) assert.equal(result.data.body.description, null);
      }
    });

    it('cắt khoảng trắng của mô tả có nội dung', () => {
      const result = parseCreate({ description: '  Ghi chú  ' });
      assert.equal(result.success, true);
      if (result.success) assert.equal(result.data.body.description, 'Ghi chú');
    });
  });

  describe('BPM yêu cầu (requiredBpm)', () => {
    it('chấp nhận BPM biên dưới 1 và biên trên 300', () => {
      assert.equal(parseCreate({ requiredBpm: 1 }).success, true);
      assert.equal(parseCreate({ requiredBpm: 300 }).success, true);
    });

    it('từ chối BPM 0, 301, -1', () => {
      for (const requiredBpm of [0, 301, -1]) assert.equal(parseCreate({ requiredBpm }).success, false, `BPM ${requiredBpm}`);
    });

    it('từ chối BPM không nguyên và kiểu chuỗi', () => {
      assert.equal(parseCreate({ requiredBpm: 90.5 }).success, false);
      assert.equal(parseCreate({ requiredBpm: '90' }).success, false);
    });

    it('chuyển BPM null hoặc undefined thành null', () => {
      for (const requiredBpm of [null, undefined]) {
        const result = parseCreate({ requiredBpm });
        assert.equal(result.success, true);
        if (result.success) assert.equal(result.data.body.requiredBpm, null);
      }
    });
  });

  describe('loại bài (kind)', () => {
    it('chấp nhận 4 loại hợp lệ', () => {
      for (const kind of ['SOLO', 'ENSEMBLE', 'BONUS', 'OTHER']) assert.equal(parseCreate({ kind }).success, true, kind);
    });

    it('từ chối loại không hợp lệ, sai chữ hoa thường hoặc thiếu', () => {
      for (const kind of ['solo', 'PRACTICE', '', null]) assert.equal(parseCreate({ kind }).success, false, String(kind));
      assert.equal(parseCreate({ kind: undefined }).success, false);
    });
  });

  describe('bản nhạc (sheetMusicId)', () => {
    it('chấp nhận id bản nhạc 1 ký tự và đúng 64 ký tự', () => {
      assert.equal(parseCreate({ sheetMusicId: 'x' }).success, true);
      assert.equal(parseCreate({ sheetMusicId: repeatChar('x', 64) }).success, true);
    });

    it('từ chối id bản nhạc 65 ký tự', () => {
      assert.equal(parseCreate({ sheetMusicId: repeatChar('x', 65) }).success, false);
    });

    it('chuyển sheetMusicId null hoặc undefined thành null', () => {
      for (const sheetMusicId of [null, undefined]) {
        const result = parseCreate({ sheetMusicId });
        assert.equal(result.success, true);
        if (result.success) assert.equal(result.data.body.sheetMusicId, null);
      }
    });

    it('sheetMusicId chuỗi rỗng bị từ chối (không được chuyển thành null)', () => {
      // Hành vi thực tế: recordId có min(1) nên '' bị loại trước khi transform `value || null` chạy.
      assert.equal(parseCreate({ sheetMusicId: '' }).success, false);
      assert.equal(parseCreate({ sheetMusicId: '   ' }).success, false);
    });
  });

  describe('lớp học (classId)', () => {
    it('chấp nhận classId 1 ký tự và đúng 64 ký tự', () => {
      assert.equal(parseCreate({ classId: 'c' }).success, true);
      assert.equal(parseCreate({ classId: repeatChar('c', 64) }).success, true);
    });

    it('từ chối classId 65 ký tự và chuỗi rỗng', () => {
      assert.equal(parseCreate({ classId: repeatChar('c', 65) }).success, false);
      assert.equal(parseCreate({ classId: '' }).success, false);
    });
  });

  describe('publish và maxSubmissions', () => {
    it('publish mặc định là false khi không gửi', () => {
      const result = parseCreate();
      assert.equal(result.success, true);
      if (result.success) assert.equal(result.data.body.publish, false);
    });

    it('publish nhận giá trị boolean true và không chấp nhận chuỗi "true"', () => {
      const published = parseCreate({ publish: true });
      assert.equal(published.success, true);
      if (published.success) assert.equal(published.data.body.publish, true);
      assert.equal(parseCreate({ publish: 'true' }).success, false);
    });

    it('maxSubmissions chấp nhận 1 và 2147483647, từ chối 0 và 2147483648', () => {
      assert.equal(parseCreate({ maxSubmissions: 1 }).success, true);
      assert.equal(parseCreate({ maxSubmissions: 2147483647 }).success, true);
      assert.equal(parseCreate({ maxSubmissions: 0 }).success, false);
      assert.equal(parseCreate({ maxSubmissions: 2147483648 }).success, false);
    });

    it('maxSubmissions có thể bỏ trống hoặc null', () => {
      assert.equal(parseCreate({ maxSubmissions: undefined }).success, true);
      assert.equal(parseCreate({ maxSubmissions: null }).success, true);
    });
  });
});

describe('updateSchema giá trị biên', () => {
  it('yêu cầu tiêu đề không rỗng và tối đa 200 ký tự', () => {
    assert.equal(parseUpdate({ title: '  ' }).success, false);
    assert.equal(parseUpdate({ title: repeatChar('a', 200) }).success, true);
    assert.equal(parseUpdate({ title: repeatChar('a', 201) }).success, false);
  });

  it('kiểm tra BPM và loại bài giống createSchema', () => {
    assert.equal(parseUpdate({ requiredBpm: 300 }).success, true);
    assert.equal(parseUpdate({ requiredBpm: 301 }).success, false);
    assert.equal(parseUpdate({ kind: 'BONUS' }).success, true);
    assert.equal(parseUpdate({ kind: 'bonus' }).success, false);
  });

  it('mô tả 1001 ký tự bị từ chối và chuỗi rỗng trở thành null', () => {
    assert.equal(parseUpdate({ description: repeatChar('d', 1001) }).success, false);
    const result = parseUpdate({ description: '' });
    assert.equal(result.success, true);
    if (result.success) assert.equal(result.data.body.description, null);
  });

  it('id trên params: 1 và 64 ký tự hợp lệ, 65 ký tự và chuỗi rỗng không hợp lệ', () => {
    assert.equal(parseUpdate({}, 'x').success, true);
    assert.equal(parseUpdate({}, repeatChar('x', 64)).success, true);
    assert.equal(parseUpdate({}, repeatChar('x', 65)).success, false);
    assert.equal(parseUpdate({}, '').success, false);
  });
});

describe('listSchema giá trị biên', () => {
  it('limit: 1 và 100 hợp lệ, 0 và 101 không hợp lệ', () => {
    assert.equal(parseList({ limit: '1' }).success, true);
    assert.equal(parseList({ limit: '100' }).success, true);
    assert.equal(parseList({ limit: '0' }).success, false);
    assert.equal(parseList({ limit: '101' }).success, false);
  });

  it('page: 1 hợp lệ, 0 và chuỗi "abc" không hợp lệ', () => {
    assert.equal(parseList({ page: '1' }).success, true);
    assert.equal(parseList({ page: '0' }).success, false);
    assert.equal(parseList({ page: 'abc' }).success, false);
  });

  it('q: đúng 100 ký tự hợp lệ, 101 ký tự không hợp lệ', () => {
    assert.equal(parseList({ q: repeatChar('q', 100) }).success, true);
    assert.equal(parseList({ q: repeatChar('q', 101) }).success, false);
  });

  it('q rỗng hoặc chỉ có khoảng trắng được chuyển thành undefined', () => {
    for (const q of ['', '   ']) {
      const result = parseList({ q });
      assert.equal(result.success, true);
      if (result.success) assert.equal(result.data.query.q, undefined);
    }
  });

  it('status và kind chỉ nhận giá trị trong enum', () => {
    for (const status of ['DRAFT', 'PUBLISHED', 'CLOSED']) assert.equal(parseList({ status }).success, true, status);
    assert.equal(parseList({ status: 'OPEN' }).success, false);
    for (const kind of ['SOLO', 'ENSEMBLE', 'BONUS', 'OTHER']) assert.equal(parseList({ kind }).success, true, kind);
    assert.equal(parseList({ kind: 'PRACTICE' }).success, false);
  });

  it('mặc định page = 1 và limit = 20 khi không gửi', () => {
    const result = parseList({});
    assert.equal(result.success, true);
    if (result.success) {
      assert.equal(result.data.query.page, 1);
      assert.equal(result.data.query.limit, 20);
    }
  });
});

describe('assignSchema giá trị biên', () => {
  const parseAssign = (assignmentIds: unknown, classIds: unknown = ['c1']) =>
    AssignmentValidation.assignSchema.safeParse({ body: { assignmentIds, classIds }, params: {}, query: {} });
  const uniqueIds = (count: number, prefix: string = 'id'): string[] => Array.from({ length: count }, (_, index) => `${prefix}${index}`);

  it('chấp nhận 1 id và 50 id', () => {
    assert.equal(parseAssign(['a1']).success, true);
    assert.equal(parseAssign(uniqueIds(50)).success, true);
  });

  it('từ chối 51 id', () => {
    assert.equal(parseAssign(uniqueIds(51)).success, false);
  });

  it('từ chối 51 id dù có nhiều phần tử trùng (giới hạn kiểm tra trước khi loại trùng)', () => {
    assert.equal(parseAssign(Array.from({ length: 51 }, () => 'same')).success, false);
  });

  it('từ chối danh sách rỗng và id là chuỗi rỗng', () => {
    assert.equal(parseAssign([]).success, false);
    assert.equal(parseAssign(['']).success, false);
  });

  it('áp dụng cùng giới hạn cho classIds', () => {
    assert.equal(parseAssign(['a1'], uniqueIds(50, 'c')).success, true);
    assert.equal(parseAssign(['a1'], uniqueIds(51, 'c')).success, false);
    assert.equal(parseAssign(['a1'], ['']).success, false);
  });
});

describe('commentSchema giá trị biên', () => {
  const parseComment = (content: unknown, id: string = 'a1') =>
    AssignmentValidation.commentSchema.safeParse({ body: { content }, params: { id }, query: {} });

  it('từ chối thiếu nội dung, chuỗi rỗng và chỉ có khoảng trắng', () => {
    assert.equal(AssignmentValidation.commentSchema.safeParse({ body: {}, params: { id: 'a1' }, query: {} }).success, false);
    assert.equal(parseComment('').success, false);
    assert.equal(parseComment('   ').success, false);
  });

  it('chấp nhận nội dung 1 ký tự và đúng 2000 ký tự, từ chối 2001 ký tự', () => {
    assert.equal(parseComment('a').success, true);
    assert.equal(parseComment(repeatChar('a', 2000)).success, true);
    assert.equal(parseComment(repeatChar('a', 2001)).success, false);
  });

  it('từ chối nội dung không phải chuỗi', () => {
    assert.equal(parseComment(123).success, false);
    assert.equal(parseComment(null).success, false);
  });

  it('cắt khoảng trắng đầu cuối của nội dung', () => {
    const result = parseComment('  Nhận xét tốt  ');
    assert.equal(result.success, true);
    if (result.success) assert.equal(result.data.body.content, 'Nhận xét tốt');
  });

  it('từ chối id bài tập rỗng', () => {
    assert.equal(parseComment('ok', '').success, false);
  });
});

describe('studentSubmissionsSchema và idSchema giá trị biên', () => {
  const parseStudentSubmissions = (id: string, studentId: string) =>
    AssignmentValidation.studentSubmissionsSchema.safeParse({ body: undefined, params: { id, studentId }, query: {} });
  const parseId = (id: string) => AssignmentValidation.idSchema.safeParse({ body: undefined, params: { id }, query: {} });

  it('studentId phải là uuid hợp lệ', () => {
    assert.equal(parseStudentSubmissions('a1', VALID_UUID).success, true);
    assert.equal(parseStudentSubmissions('a1', 'abc').success, false);
    assert.equal(parseStudentSubmissions('a1', '').success, false);
  });

  it('id bài tập trong studentSubmissionsSchema: 1 và 64 ký tự hợp lệ, 65 và chuỗi rỗng không hợp lệ', () => {
    assert.equal(parseStudentSubmissions('x', VALID_UUID).success, true);
    assert.equal(parseStudentSubmissions(repeatChar('x', 64), VALID_UUID).success, true);
    assert.equal(parseStudentSubmissions(repeatChar('x', 65), VALID_UUID).success, false);
    assert.equal(parseStudentSubmissions('', VALID_UUID).success, false);
  });

  it('idSchema: id 1 và 64 ký tự hợp lệ, 65 và chuỗi rỗng không hợp lệ', () => {
    assert.equal(parseId('x').success, true);
    assert.equal(parseId(repeatChar('x', 64)).success, true);
    assert.equal(parseId(repeatChar('x', 65)).success, false);
    assert.equal(parseId('').success, false);
  });
});
