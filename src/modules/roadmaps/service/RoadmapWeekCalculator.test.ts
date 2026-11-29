import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import DateTimeUtil from '../../../utils/DateTimeUtil.ts';
import RoadmapWeekCalculator from './RoadmapWeekCalculator.ts';

describe('RoadmapWeekCalculator', () => {
  describe('buildWeekWindow (Tính toán khung thời gian 7 ngày cho mỗi tuần)', () => {
    const classStartDate = '2026-09-01'; // Thứ ba

    it('tuần 1 chạy từ ngày bắt đầu đến ngày thứ 7 (start + 6 ngày)', () => {
      const window = RoadmapWeekCalculator.buildWeekWindow(classStartDate, 1);
      assert.deepEqual(window, {
        startDate: '2026-09-01',
        endDate: '2026-09-07'
      });
    });

    it('tuần 2 chạy từ ngày thứ 8 đến ngày thứ 14', () => {
      const window = RoadmapWeekCalculator.buildWeekWindow(classStartDate, 2);
      assert.deepEqual(window, {
        startDate: '2026-09-08',
        endDate: '2026-09-14'
      });
    });

    it('tuần 6 (tuần cuối) chạy từ start + 35 ngày đến start + 41 ngày (tổng 42 ngày = 6 tuần)', () => {
      const window = RoadmapWeekCalculator.buildWeekWindow(classStartDate, 6);
      assert.deepEqual(window, {
        startDate: '2026-10-06',
        endDate: '2026-10-12'
      });
    });

    it('giá trị biên: lớp học bắt đầu vào cuối tháng chuyển sang tháng mới', () => {
      const window = RoadmapWeekCalculator.buildWeekWindow('2026-10-28', 1);
      assert.deepEqual(window, {
        startDate: '2026-10-28',
        endDate: '2026-11-03'
      });
    });
  });

  describe('resolveStatus (Xác định trạng thái tuần: PAST, CURRENT, UPCOMING)', () => {
    const window = { startDate: '2026-09-08', endDate: '2026-09-14' };

    it('UPCOMING khi ngày hiện tại trước ngày bắt đầu tuần học', () => {
      assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2026-09-05'), 'UPCOMING');
    });

    it('CURRENT khi ngày hiện tại nằm trong tuần học', () => {
      assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2026-09-10'), 'CURRENT');
    });

    it('PAST khi ngày hiện tại sau ngày kết thúc tuần học', () => {
      assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2026-09-20'), 'PAST');
    });

    describe('Giá trị biên (Boundary cases)', () => {
      it('đúng ngày bắt đầu tuần học: CURRENT', () => {
        assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2026-09-08'), 'CURRENT');
      });

      it('đúng ngày kết thúc tuần học: CURRENT', () => {
        assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2026-09-14'), 'CURRENT');
      });

      it('trước ngày bắt đầu đúng 1 ngày: UPCOMING', () => {
        assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2026-09-07'), 'UPCOMING');
      });

      it('sau ngày kết thúc đúng 1 ngày: PAST', () => {
        assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2026-09-15'), 'PAST');
      });
    });
  });

  describe('buildWeekWindow với tuần ngoài khoảng 1..6 (ngoại suy)', () => {
    const classStartDate = '2026-09-01';

    it('tuần 0 lùi về trước ngày bắt đầu 7 ngày: 2026-08-25 đến 2026-08-31', () => {
      assert.deepEqual(RoadmapWeekCalculator.buildWeekWindow(classStartDate, 0), {
        startDate: '2026-08-25',
        endDate: '2026-08-31'
      });
    });

    it('tuần 7 bắt đầu sau tuần 6 đúng 7 ngày: 2026-10-13 đến 2026-10-19', () => {
      assert.deepEqual(RoadmapWeekCalculator.buildWeekWindow(classStartDate, 7), {
        startDate: '2026-10-13',
        endDate: '2026-10-19'
      });
    });
  });

  describe('buildWeekWindow qua ranh giới năm và năm nhuận', () => {
    it('lớp bắt đầu 2026-12-28: tuần 1 kết thúc 2027-01-03 và tuần 2 là 2027-01-04 đến 2027-01-10', () => {
      assert.deepEqual(RoadmapWeekCalculator.buildWeekWindow('2026-12-28', 1), {
        startDate: '2026-12-28',
        endDate: '2027-01-03'
      });
      assert.deepEqual(RoadmapWeekCalculator.buildWeekWindow('2026-12-28', 2), {
        startDate: '2027-01-04',
        endDate: '2027-01-10'
      });
    });

    it('năm 2028 là năm nhuận: lớp bắt đầu 2028-02-24 thì tuần 1 kết thúc 2028-03-01', () => {
      assert.deepEqual(RoadmapWeekCalculator.buildWeekWindow('2028-02-24', 1), {
        startDate: '2028-02-24',
        endDate: '2028-03-01'
      });
    });
  });

  describe('buildWeekWindow tính chất của 6 tuần học', () => {
    const classStartDate = '2026-09-01';
    const weekNumbers = [1, 2, 3, 4, 5, 6];

    it('mỗi tuần từ 1 đến 6 dài đúng 7 ngày (tính cả ngày đầu và ngày cuối)', () => {
      for (const weekNumber of weekNumbers) {
        const window = RoadmapWeekCalculator.buildWeekWindow(classStartDate, weekNumber);
        assert.equal(DateTimeUtil.diffDays(window.startDate, window.endDate) + 1, 7, `tuần ${weekNumber}`);
      }
    });

    it('sáu khung tuần liền kề nhau: ngày kết thúc tuần k + 1 ngày = ngày bắt đầu tuần k+1', () => {
      for (const weekNumber of [1, 2, 3, 4, 5]) {
        const current = RoadmapWeekCalculator.buildWeekWindow(classStartDate, weekNumber);
        const next = RoadmapWeekCalculator.buildWeekWindow(classStartDate, weekNumber + 1);
        assert.equal(DateTimeUtil.addDays(current.endDate, 1), next.startDate, `giữa tuần ${weekNumber} và ${weekNumber + 1}`);
      }
    });
  });

  describe('resolveStatus với khung một ngày và ranh giới', () => {
    // Khung một ngày: startDate và endDate trùng nhau nên hai ranh giới cùng là một ngày.
    const oneDayWindow = { startDate: '2026-09-10', endDate: '2026-09-10' };

    it('hôm nay đúng bằng ngày bắt đầu của khung một ngày: CURRENT', () => {
      assert.equal(RoadmapWeekCalculator.resolveStatus(oneDayWindow, '2026-09-10'), 'CURRENT');
    });

    it('hôm nay đúng bằng ngày kết thúc (startDate = endDate) của khung một ngày: CURRENT', () => {
      assert.equal(RoadmapWeekCalculator.resolveStatus(oneDayWindow, '2026-09-10'), 'CURRENT');
    });

    it('hôm nay trước ngày bắt đầu đúng 1 ngày (startDate - 1): UPCOMING', () => {
      assert.equal(RoadmapWeekCalculator.resolveStatus(oneDayWindow, '2026-09-09'), 'UPCOMING');
    });

    it('hôm nay sau ngày kết thúc đúng 1 ngày (endDate + 1): PAST', () => {
      assert.equal(RoadmapWeekCalculator.resolveStatus(oneDayWindow, '2026-09-11'), 'PAST');
    });
  });

  describe('resolveStatus so sánh chuỗi qua ranh giới tháng và năm', () => {
    it('khung 2026-10-28 đến 2026-11-03: ngày 2026-10-31 và 2026-11-01 là CURRENT', () => {
      const window = { startDate: '2026-10-28', endDate: '2026-11-03' };
      assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2026-10-31'), 'CURRENT');
      assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2026-11-01'), 'CURRENT');
    });

    it('khung 2026-10-28 đến 2026-11-03: ngày 2026-10-27 là UPCOMING và 2026-11-04 là PAST', () => {
      const window = { startDate: '2026-10-28', endDate: '2026-11-03' };
      assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2026-10-27'), 'UPCOMING');
      assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2026-11-04'), 'PAST');
    });

    it('khung qua năm 2026-12-28 đến 2027-01-03: ngày 2027-01-01 là CURRENT, 2026-12-31 là CURRENT', () => {
      const window = { startDate: '2026-12-28', endDate: '2027-01-03' };
      assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2026-12-31'), 'CURRENT');
      assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2027-01-01'), 'CURRENT');
    });

    it('khung qua năm: ngày 2027-01-04 là PAST và 2026-12-27 là UPCOMING', () => {
      const window = { startDate: '2026-12-28', endDate: '2027-01-03' };
      assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2027-01-04'), 'PAST');
      assert.equal(RoadmapWeekCalculator.resolveStatus(window, '2026-12-27'), 'UPCOMING');
    });
  });
});
