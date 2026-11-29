import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import ProgressValidation from './ProgressValidation.ts';

const parse = (query: unknown, params: unknown = { classId: 'class-1' }) =>
  ProgressValidation.progressSchema.safeParse({ body: undefined, params, query });

describe('ProgressValidation.progressSchema', () => {
  it('áp dụng mặc định sortBy = studentCode, sortDir = asc khi query rỗng', () => {
    const result = parse({});
    assert.equal(result.success, true);
    if (result.success) {
      assert.equal(result.data.query.sortBy, 'studentCode');
      assert.equal(result.data.query.sortDir, 'asc');
      assert.equal(result.data.query.status, undefined);
      assert.equal(result.data.query.q, undefined);
    }
  });

  it('status chỉ nhận ON_TRACK, AT_RISK, BEHIND', () => {
    for (const status of ['ON_TRACK', 'AT_RISK', 'BEHIND']) assert.equal(parse({ status }).success, true, status);
    for (const status of ['on_track', 'DONE', '']) assert.equal(parse({ status }).success, false, status);
  });

  it('sortBy chỉ nhận studentCode, username, averageAccuracy', () => {
    for (const sortBy of ['studentCode', 'username', 'averageAccuracy']) assert.equal(parse({ sortBy }).success, true, sortBy);
    for (const sortBy of ['email', 'USERNAME', '']) assert.equal(parse({ sortBy }).success, false, sortBy);
  });

  it('sortDir chỉ nhận asc hoặc desc', () => {
    assert.equal(parse({ sortDir: 'asc' }).success, true);
    assert.equal(parse({ sortDir: 'desc' }).success, true);
    assert.equal(parse({ sortDir: 'ASC' }).success, false);
    assert.equal(parse({ sortDir: '' }).success, false);
  });

  it('q: biên 100 hợp lệ, 101 bị từ chối, khoảng trắng hai đầu được trim', () => {
    assert.equal(parse({ q: 'a'.repeat(100) }).success, true);
    assert.equal(parse({ q: 'a'.repeat(101) }).success, false);
    assert.equal(parse({ q: ` ${'a'.repeat(100)} ` }).success, true);
    assert.equal(parse({ q: '' }).success, true);
  });

  it('params.classId: biên 1 hợp lệ, rỗng hoặc thiếu bị từ chối', () => {
    assert.equal(parse({}, { classId: 'a' }).success, true);
    assert.equal(parse({}, { classId: '' }).success, false);
    assert.equal(parse({}, {}).success, false);
  });
});
