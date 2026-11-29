import { describe, expect, it } from 'vitest';
import StudentRowValidator from '../../src/modules/classes/service/StudentRowValidator.ts';

const STUDENT = 1;
const TEACHER = 2;

function buildContext(
  users: Backend.ExistingUserSnapshot[] = [],
  activeMemberIds: string[] = []
): Backend.StudentValidationContext {
  return {
    usersByEmail: new Map(users.map((user) => [user.email, user])),
    usersByStudentCode: new Map(users.filter((user) => user.studentCode).map((user) => [user.studentCode as string, user])),
    activeMemberIds: new Set(activeMemberIds),
    studentRole: STUDENT
  };
}

function row(rowNumber: number, studentCode: string, fullName: string, email: string): Backend.RawStudentRow {
  return { rowNumber, studentCode, fullName, email };
}

describe('StudentRowValidator', () => {
  it('normalizes whitespace, email case and student code case', () => {
    expect(StudentRowValidator.normalizeRow(row(2, ' se171234 ', '  Trần   Minh Anh ', ' AnhTM@FPT.edu.vn '))).toEqual(
      row(2, 'SE171234', 'Trần Minh Anh', 'anhtm@fpt.edu.vn')
    );
  });

  it('accepts a valid new student with a Vietnamese UTF-8 name', () => {
    const [result] = StudentRowValidator.validateRows([row(2, 'SE171234', 'Ngô Thảo My', 'mynt@fpt.edu.vn')], buildContext());
    expect(result).toMatchObject({ isValid: true, reason: null, existingUserId: null, fullName: 'Ngô Thảo My' });
  });

  it('reports which required field is missing', () => {
    const results = StudentRowValidator.validateRows([
      row(2, '', 'A', 'a@fpt.edu.vn'),
      row(3, 'SE1', '', 'b@fpt.edu.vn'),
      row(4, 'SE2', 'C', '')
    ], buildContext());
    expect(results.map((result) => [result.reason, result.reasonField])).toEqual([
      ['Thiếu mã sinh viên', 'studentCode'],
      ['Thiếu họ tên', 'fullName'],
      ['Thiếu email', 'email']
    ]);
  });

  it('rejects an invalid email and overly long fields', () => {
    const results = StudentRowValidator.validateRows([
      row(2, 'SE1', 'A', 'not-an-email'),
      row(3, 'SE2', 'x'.repeat(101), 'b@fpt.edu.vn')
    ], buildContext());
    expect(results[0].reason).toBe('Email không hợp lệ');
    expect(results[1].reason).toBe('Họ tên quá dài (tối đa 100 ký tự)');
  });

  it('flags duplicates inside the file by email (case-insensitive) or student code', () => {
    const results = StudentRowValidator.validateRows([
      row(2, 'SE1', 'A', 'a@fpt.edu.vn'),
      row(12, 'SE9', 'A again', 'A@FPT.edu.vn'),
      row(13, 'se1', 'Other', 'other@fpt.edu.vn')
    ], buildContext());
    expect(results.map((result) => result.reason)).toEqual([null, 'Trùng dòng 2 trong file', 'Trùng dòng 2 trong file']);
  });

  it('flags a student who is already an active member', () => {
    const context = buildContext([{ id: 'u1', email: 'baolq@fpt.edu.vn', studentCode: 'SE170087', role: STUDENT }], ['u1']);
    const [result] = StudentRowValidator.validateRows([row(19, 'SE170087', 'Lê Quốc Bảo', 'baolq@fpt.edu.vn')], context);
    expect(result).toMatchObject({ isValid: false, reason: 'Đã có trong lớp', existingUserId: 'u1' });
  });

  it('flags conflicts with existing users (DBR-01)', () => {
    const context = buildContext([
      { id: 'u1', email: 'owner@fpt.edu.vn', studentCode: 'SE1', role: STUDENT },
      { id: 'u2', email: 'coded@fpt.edu.vn', studentCode: 'SE2', role: STUDENT },
      { id: 'u3', email: 'teacher@fpt.edu.vn', studentCode: null, role: TEACHER }
    ]);
    const results = StudentRowValidator.validateRows([
      row(2, 'SE1', 'A', 'someone-else@fpt.edu.vn'),
      row(3, 'SE3', 'B', 'coded@fpt.edu.vn'),
      row(4, 'SE4', 'C', 'teacher@fpt.edu.vn')
    ], context);
    expect(results.map((result) => result.reason)).toEqual([
      'Mã sinh viên đã thuộc tài khoản có email khác',
      'Email đã gắn với mã sinh viên khác',
      'Email thuộc tài khoản không phải sinh viên'
    ]);
  });

  it('accepts an existing student without a code and links the existing account', () => {
    const context = buildContext([{ id: 'u5', email: 'nocode@fpt.edu.vn', studentCode: null, role: STUDENT }]);
    const [result] = StudentRowValidator.validateRows([row(2, 'SE5', 'E', 'nocode@fpt.edu.vn')], context);
    expect(result).toMatchObject({ isValid: true, existingUserId: 'u5' });
  });

  it('recognizes fully empty rows', () => {
    expect(StudentRowValidator.isEmptyRow({ studentCode: ' ', fullName: '', email: '' })).toBe(true);
    expect(StudentRowValidator.isEmptyRow({ studentCode: '', fullName: 'A', email: '' })).toBe(false);
  });
});

describe('StudentRowValidator: giá trị biên và vùng', () => {
  const MAX = { studentCode: 50, fullName: 100, email: 255 };
  const emailOfLength = (length: number): string => `${'a'.repeat(length - '@b.com'.length)}@b.com`;
  const validate = (...rows: Backend.RawStudentRow[]) => StudentRowValidator.validateRows(rows, buildContext());

  it('studentCode: đúng 50 ký tự hợp lệ, 51 ký tự bị từ chối', () => {
    const [atMax, overMax] = validate(
      row(2, 'S'.repeat(MAX.studentCode), 'A', 'a@fpt.edu.vn'),
      row(3, 'S'.repeat(MAX.studentCode + 1), 'B', 'b@fpt.edu.vn')
    );
    expect(atMax.isValid).toBe(true);
    expect(overMax).toMatchObject({ isValid: false, reasonField: 'studentCode', reason: 'Mã sinh viên quá dài (tối đa 50 ký tự)' });
  });

  it('fullName: đúng 100 ký tự hợp lệ, 101 ký tự bị từ chối', () => {
    const [atMax, overMax] = validate(
      row(2, 'SE1', 'A'.repeat(MAX.fullName), 'a@fpt.edu.vn'),
      row(3, 'SE2', 'A'.repeat(MAX.fullName + 1), 'b@fpt.edu.vn')
    );
    expect(atMax.isValid).toBe(true);
    expect(overMax).toMatchObject({ isValid: false, reasonField: 'fullName' });
  });

  it('email: đúng 255 ký tự hợp lệ, 256 ký tự bị từ chối', () => {
    const [atMax, overMax] = validate(
      row(2, 'SE1', 'A', emailOfLength(MAX.email)),
      row(3, 'SE2', 'B', emailOfLength(MAX.email + 1))
    );
    expect(atMax.isValid).toBe(true);
    expect(overMax).toMatchObject({ isValid: false, reasonField: 'email', reason: 'Email quá dài (tối đa 255 ký tự)' });
  });

  it('độ dài được đếm sau khi chuẩn hóa (trim và gộp khoảng trắng)', () => {
    const padded = `  ${'A'.repeat(MAX.fullName)}  `;
    const spaced = `${'A'.repeat(49)}     ${'B'.repeat(50)}`; // 49 + 1 + 50 = 100 sau khi gộp
    const [trimmed, collapsed] = validate(row(2, 'SE1', padded, 'a@fpt.edu.vn'), row(3, 'SE2', spaced, 'b@fpt.edu.vn'));
    expect(trimmed.isValid).toBe(true);
    expect(collapsed.isValid).toBe(true);
    expect(collapsed.fullName).toHaveLength(100);
  });

  it('chỉ chứa khoảng trắng được coi là thiếu', () => {
    const results = validate(row(2, '   ', 'A', 'a@fpt.edu.vn'), row(3, 'SE1', ' \t ', 'b@fpt.edu.vn'), row(4, 'SE2', 'C', '  '));
    expect(results.map((result) => result.reasonField)).toEqual(['studentCode', 'fullName', 'email']);
  });

  it('thứ tự ưu tiên: thiếu trường được báo trước quá dài, quá dài trước email sai', () => {
    const [missingAndLong] = validate(row(2, '', 'A'.repeat(101), 'bad'));
    expect(missingAndLong).toMatchObject({ reasonField: 'studentCode', reason: 'Thiếu mã sinh viên' });
    const [longAndBadEmail] = validate(row(3, 'SE1', 'A'.repeat(101), 'bad'));
    expect(longAndBadEmail).toMatchObject({ reasonField: 'fullName' });
  });

  it('định dạng email: biên hợp lệ và không hợp lệ', () => {
    const invalid = ['a', 'a@', '@b.com', 'a@b', 'a@b.', 'a b@c.com', 'a@b c.com', 'a@@b.com'];
    for (const email of invalid) {
      const [result] = validate(row(2, 'SE1', 'A', email));
      expect(result.reason, email).toBe('Email không hợp lệ');
    }
    for (const email of ['a@b.c', 'a.b+x@fpt.edu.vn', 'A@B.COM']) {
      expect(validate(row(2, 'SE1', 'A', email))[0].isValid, email).toBe(true);
    }
  });

  it('trùng lặp: lần xuất hiện thứ 3 vẫn trỏ về dòng đầu tiên', () => {
    const results = validate(
      row(2, 'SE1', 'A', 'a@fpt.edu.vn'),
      row(3, 'SE2', 'B', 'a@fpt.edu.vn'),
      row(4, 'SE3', 'C', 'a@fpt.edu.vn')
    );
    expect(results.map((result) => result.reason)).toEqual([null, 'Trùng dòng 2 trong file', 'Trùng dòng 2 trong file']);
  });

  it('trùng cả email và mã: ưu tiên báo trùng email', () => {
    const [, second] = validate(row(2, 'SE1', 'A', 'a@fpt.edu.vn'), row(3, 'SE1', 'A', 'a@fpt.edu.vn'));
    expect(second).toMatchObject({ reasonField: 'email', reason: 'Trùng dòng 2 trong file' });
  });

  it('dòng đầu bị lỗi dữ liệu vẫn được nhớ để các dòng sau bị báo trùng', () => {
    const results = validate(row(2, 'SE1', '', 'a@fpt.edu.vn'), row(3, 'SE2', 'B', 'a@fpt.edu.vn'));
    expect(results[0].reason).toBe('Thiếu họ tên');
    expect(results[1].reason).toBe('Trùng dòng 2 trong file');
  });

  it('dòng không có email không được ghi nhớ làm khóa trùng', () => {
    const results = validate(row(2, 'SE1', 'A', ''), row(3, 'SE2', 'B', ''));
    expect(results.map((result) => result.reason)).toEqual(['Thiếu email', 'Thiếu email']);
  });

  it('danh sách rỗng trả về mảng rỗng', () => {
    expect(validate()).toEqual([]);
  });

  it('dòng toàn khoảng trắng và dòng chỉ thiếu một trường được phân biệt bởi isEmptyRow', () => {
    expect(StudentRowValidator.isEmptyRow({ studentCode: ' \t', fullName: ' ', email: '\n' })).toBe(true);
    expect(StudentRowValidator.isEmptyRow({ studentCode: '', fullName: '', email: 'a@b.c' })).toBe(false);
    expect(StudentRowValidator.isEmptyRow({ studentCode: undefined as unknown as string, fullName: '', email: '' })).toBe(true);
  });

  it('đã có trong lớp được ưu tiên hơn xung đột mã và email', () => {
    const context = buildContext([{ id: 'u1', email: 'a@fpt.edu.vn', studentCode: 'SE9', role: STUDENT }], ['u1']);
    const [result] = StudentRowValidator.validateRows([row(2, 'SE1', 'A', 'a@fpt.edu.vn')], context);
    expect(result.reason).toBe('Đã có trong lớp');
  });

  it('tài khoản tồn tại không phải sinh viên và chưa có mã: báo không phải sinh viên', () => {
    const context = buildContext([{ id: 'u3', email: 't@fpt.edu.vn', studentCode: null, role: TEACHER }]);
    const [result] = StudentRowValidator.validateRows([row(2, 'SE1', 'A', 't@fpt.edu.vn')], context);
    expect(result).toMatchObject({ isValid: false, reason: 'Email thuộc tài khoản không phải sinh viên', existingUserId: 'u3' });
  });

  it('mã sinh viên khớp tài khoản cùng email: hợp lệ và liên kết tài khoản', () => {
    const context = buildContext([{ id: 'u9', email: 'x@fpt.edu.vn', studentCode: 'SE9', role: STUDENT }]);
    const [result] = StudentRowValidator.validateRows([row(2, 'se9', 'X', 'X@fpt.edu.vn')], context);
    expect(result).toMatchObject({ isValid: true, existingUserId: 'u9' });
  });
});
