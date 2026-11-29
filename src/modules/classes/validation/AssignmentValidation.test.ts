import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import AssignmentValidation from './AssignmentValidation.ts';

const parseListMine = (query: Record<string, unknown>) =>
  AssignmentValidation.listMineSchema.safeParse({ body: undefined, params: {}, query });

describe('listMineSchema', () => {
  describe('enum status, type, sortBy, sortDir', () => {
    it('status chỉ nhận PASSED, SUBMITTED, OVERDUE, NOT_SUBMITTED', () => {
      for (const status of ['PASSED', 'SUBMITTED', 'OVERDUE', 'NOT_SUBMITTED']) {
        assert.equal(parseListMine({ status }).success, true, status);
      }
      for (const status of ['DRAFT', 'passed', '']) {
        assert.equal(parseListMine({ status }).success, false, status);
      }
    });

    it('type chỉ nhận BONUS hoặc NON_BONUS', () => {
      assert.equal(parseListMine({ type: 'BONUS' }).success, true);
      assert.equal(parseListMine({ type: 'NON_BONUS' }).success, true);
      assert.equal(parseListMine({ type: 'SOLO' }).success, false);
      assert.equal(parseListMine({ type: 'bonus' }).success, false);
    });

    it('sortBy chỉ nhận deadline hoặc title', () => {
      assert.equal(parseListMine({ sortBy: 'deadline' }).success, true);
      assert.equal(parseListMine({ sortBy: 'title' }).success, true);
      assert.equal(parseListMine({ sortBy: 'createdAt' }).success, false);
    });

    it('sortDir chỉ nhận asc hoặc desc', () => {
      assert.equal(parseListMine({ sortDir: 'asc' }).success, true);
      assert.equal(parseListMine({ sortDir: 'desc' }).success, true);
      assert.equal(parseListMine({ sortDir: 'ASC' }).success, false);
    });
  });

  describe('giá trị mặc định', () => {
    it('sortBy mặc định là deadline và sortDir mặc định là asc khi không gửi', () => {
      const result = parseListMine({});
      assert.equal(result.success, true);
      if (result.success) {
        assert.equal(result.data.query.sortBy, 'deadline');
        assert.equal(result.data.query.sortDir, 'asc');
      }
    });

    it('các trường tùy chọn (classId, status, type, q) có thể bỏ trống', () => {
      const result = parseListMine({});
      assert.equal(result.success, true);
      if (result.success) {
        assert.equal(result.data.query.classId, undefined);
        assert.equal(result.data.query.status, undefined);
        assert.equal(result.data.query.type, undefined);
        assert.equal(result.data.query.q, undefined);
      }
    });
  });

  describe('q (từ khóa tìm kiếm)', () => {
    it('chấp nhận đúng 100 ký tự và từ chối 101 ký tự', () => {
      assert.equal(parseListMine({ q: 'a'.repeat(100) }).success, true);
      assert.equal(parseListMine({ q: 'a'.repeat(101) }).success, false);
    });

    it('cắt khoảng trắng trước khi kiểm tra độ dài', () => {
      const result = parseListMine({ q: `  ${'a'.repeat(100)}  ` });
      assert.equal(result.success, true);
      if (result.success) assert.equal(result.data.query.q, 'a'.repeat(100));
      assert.equal(parseListMine({ q: `  ${'a'.repeat(101)}  ` }).success, false);
    });

    it('chuỗi chỉ có khoảng trắng được trim thành chuỗi rỗng và vẫn hợp lệ', () => {
      const result = parseListMine({ q: '   ' });
      assert.equal(result.success, true);
      if (result.success) assert.equal(result.data.query.q, '');
    });
  });

  describe('classId', () => {
    it('chuỗi rỗng bị từ chối', () => {
      assert.equal(parseListMine({ classId: '' }).success, false);
    });

    it('classId 1 ký tự hợp lệ', () => {
      const result = parseListMine({ classId: 'c' });
      assert.equal(result.success, true);
      if (result.success) assert.equal(result.data.query.classId, 'c');
    });
  });
});
