import { describe, expect, it, vi, afterEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { transformTasks } from '../../scripts/lib/tasks.js';
import { taskReset } from '@/utils/taskSchedule';
import TaskChecklist from '@/components/planner/TaskChecklist.vue';
import { loadFromStorage } from '@/utils/storage';
import { buildSnapshot } from '@/services/cloudSync';

vi.mock('@/composables/useLocale', () => ({ useLocale: () => ({ tUI: key => key }) }));
vi.mock('@/router', () => ({ default: {} }));
const monday = Date.parse('2027-01-04T05:00:00+09:00');
const day = 86400000;
const tower = { id: 'tower', name: '역경의 탑', type: 'periodic', nextReset: '2027-01-04' };

describe('Task sheet and checklist', () => {
  afterEach(() => { vi.useRealTimers(); localStorage.clear(); });
  it('rolls daily and weekly checks over at Monday 05:00 KST', () => {
    for (const type of ['daily', 'weekly']) {
      expect(taskReset({ type }, monday - 1)).toBe(monday);
      expect(taskReset({ type }, monday)).toBe(monday + (type === 'daily' ? 1 : 7) * day);
    }
  });
  it('never infers an unknown cycle and skips missed intervals', () => {
    expect(taskReset(tower, monday)).toBeNull();
    expect(taskReset({ ...tower, interval: 14 }, monday + 28 * day)).toBe(monday + 42 * day);
  });
  it('rejects duplicate ids, impossible dates and invalid intervals', () => {
    expect(() => transformTasks([tower, tower])).toThrow();
    expect(() => transformTasks([{ ...tower, nextReset: '2027-02-29' }])).toThrow();
    expect(() => transformTasks([{ ...tower, interval: '-3' }])).toThrow();
  });
  it('saves a check in the synced game snapshot, restores it and disables a stale schedule', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(monday - 5000);
    const props = { tasks: [tower], gameId: 'wutheringwave' };
    const first = mount(TaskChecklist, { props });
    await first.get('input').setValue(true);
    expect(loadFromStorage('tasks', {}, props.gameId)).toEqual({ tower: monday });
    expect(buildSnapshot()).toHaveProperty('gameplanner_tasks_wutheringwave');
    first.unmount();
    const second = mount(TaskChecklist, { props });
    expect(second.get('input').element.checked).toBe(true);
    await vi.advanceTimersByTimeAsync(15000);
    expect(second.get('input').element.disabled).toBe(true);
    expect(second.get('input').element.checked).toBe(false);
    second.unmount();
  });
});
