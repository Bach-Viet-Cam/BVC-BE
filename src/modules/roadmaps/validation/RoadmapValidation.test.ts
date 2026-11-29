import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import RoadmapConstant from '../constant/RoadmapConstant.ts';
import RoadmapValidation from './RoadmapValidation.ts';

const instrumentId = '6a841ea4-c0cb-4c36-bdcd-bb81bf4b42a8';
const exerciseId = '0b5fbd4c-7c2e-4f4d-9a39-2d3c6b5c9f10';

const validWeek = (overrides: Record<string, unknown> = {}) => ({
  weekNumber: 1,
  title: 'Tuần 1',
  content: 'Nội dung',
  exerciseIds: [],
  ...overrides
});

const saveInput = (body: Record<string, unknown> = {}, params: Record<string, unknown> = { instrumentId }) => ({
  body: { weeks: [validWeek()], baseVersion: null, ...body },
  params,
  query: {}
});

describe('RoadmapValidation.saveVersionSchema', () => {
  describe('baseVersion', () => {
    it('chấp nhận null (khung chuẩn), 1 và 2', () => {
      for (const baseVersion of [null, 1, 2]) {
        assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({ baseVersion })).success, true);
      }
    });
    it('từ chối 0, số âm, số thập phân, chuỗi và thiếu trường', () => {
      for (const baseVersion of [0, -1, 1.5, '1']) {
        assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({ baseVersion })).success, false, `baseVersion=${String(baseVersion)}`);
      }
      const { baseVersion: _omitted, ...bodyWithoutBase } = saveInput().body;
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse({ ...saveInput(), body: bodyWithoutBase }).success, false);
    });
  });

  describe('weeks', () => {
    it('chấp nhận mảng rỗng ở mức schema (giới hạn độ dài do RoadmapValidator kiểm tra)', () => {
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({ weeks: [] })).success, true);
    });
    it('chấp nhận weekNumber là số nguyên', () => {
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({ weeks: [validWeek({ weekNumber: 6 })] })).success, true);
    });
    it('từ chối weekNumber là số thập phân hoặc chuỗi', () => {
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({ weeks: [validWeek({ weekNumber: 1.5 })] })).success, false);
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({ weeks: [validWeek({ weekNumber: '1' })] })).success, false);
    });
    it('title và content phải là chuỗi, chuỗi rỗng vẫn được chấp nhận ở mức schema', () => {
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({ weeks: [validWeek({ title: '', content: '' })] })).success, true);
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({ weeks: [validWeek({ title: 1 })] })).success, false);
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({ weeks: [validWeek({ content: null })] })).success, false);
    });
    it('exerciseIds phải là uuid, mảng rỗng được chấp nhận', () => {
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({ weeks: [validWeek({ exerciseIds: [exerciseId] })] })).success, true);
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({ weeks: [validWeek({ exerciseIds: [] })] })).success, true);
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({ weeks: [validWeek({ exerciseIds: ['not-a-uuid'] })] })).success, false);
    });
    it('giới hạn độ dài tiêu đề và nội dung không bị kiểm tra ở schema', () => {
      const longTitle = 'a'.repeat(RoadmapConstant.limits.TITLE_MAX + 1);
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({ weeks: [validWeek({ title: longTitle })] })).success, true);
    });
  });

  describe('params.instrumentId', () => {
    it('chấp nhận uuid hợp lệ', () => {
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput()).success, true);
    });
    it('từ chối uuid không hợp lệ', () => {
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({}, { instrumentId: 'abc' })).success, false);
    });
    it('từ chối khi thiếu instrumentId', () => {
      assert.equal(RoadmapValidation.saveVersionSchema.safeParse(saveInput({}, {})).success, false);
    });
  });
});

describe('RoadmapValidation.exercisesSchema', () => {
  const input = (q?: unknown) => ({ body: undefined, params: { instrumentId }, query: q === undefined ? {} : { q } });

  it('chấp nhận q có độ dài đúng SEARCH_MAX (100)', () => {
    assert.equal(RoadmapValidation.exercisesSchema.safeParse(input('a'.repeat(100))).success, true);
  });
  it('từ chối q vượt quá SEARCH_MAX (101)', () => {
    assert.equal(RoadmapValidation.exercisesSchema.safeParse(input('a'.repeat(101))).success, false);
  });
  it('cắt khoảng trắng đầu cuối của q', () => {
    const result = RoadmapValidation.exercisesSchema.safeParse(input('  hanon  '));
    assert.equal(result.success, true);
    if (result.success) assert.equal(result.data.query.q, 'hanon');
  });
  it('chuỗi rỗng được chuyển thành undefined', () => {
    const result = RoadmapValidation.exercisesSchema.safeParse(input(''));
    assert.equal(result.success, true);
    if (result.success) assert.equal(result.data.query.q, undefined);
  });
  it('chuỗi chỉ có khoảng trắng được chuyển thành undefined', () => {
    const result = RoadmapValidation.exercisesSchema.safeParse(input('   '));
    assert.equal(result.success, true);
    if (result.success) assert.equal(result.data.query.q, undefined);
  });
  it('chấp nhận khi thiếu q', () => {
    const result = RoadmapValidation.exercisesSchema.safeParse(input());
    assert.equal(result.success, true);
    if (result.success) assert.equal(result.data.query.q, undefined);
  });
  it('từ chối instrumentId không phải uuid', () => {
    assert.equal(RoadmapValidation.exercisesSchema.safeParse({ body: undefined, params: { instrumentId: 'x' }, query: {} }).success, false);
  });
});

describe('RoadmapValidation.classRoadmapSchema', () => {
  it('chấp nhận params.id là uuid', () => {
    assert.equal(RoadmapValidation.classRoadmapSchema.safeParse({ body: undefined, params: { id: instrumentId }, query: {} }).success, true);
  });
  it('từ chối params.id không phải uuid', () => {
    assert.equal(RoadmapValidation.classRoadmapSchema.safeParse({ body: undefined, params: { id: '123' }, query: {} }).success, false);
  });
});

describe('RoadmapValidation.instrumentSchema', () => {
  it('chấp nhận instrumentId là uuid', () => {
    assert.equal(RoadmapValidation.instrumentSchema.safeParse({ body: undefined, params: { instrumentId }, query: {} }).success, true);
  });
  it('từ chối khi thiếu instrumentId', () => {
    assert.equal(RoadmapValidation.instrumentSchema.safeParse({ body: undefined, params: {}, query: {} }).success, false);
  });
});

describe('RoadmapValidation.listSchema', () => {
  it('chấp nhận params và query rỗng', () => {
    assert.equal(RoadmapValidation.listSchema.safeParse({ body: undefined, params: {}, query: {} }).success, true);
  });
});
