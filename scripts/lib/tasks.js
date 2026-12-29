export function transformTasks(rows) {
  const ids = new Set();
  return rows.filter(row => Object.values(row).some(Boolean)).map(row => {
    const { id, name, type, nextReset, interval } = row;
    if (!/^[\w-]+$/.test(id || '') || ids.has(id) || !name?.trim() ||
        !['daily', 'weekly', 'periodic'].includes(type)) {
      throw new Error('Task: invalid or duplicate task ' + id);
    }
    ids.add(id);
    if (type !== 'periodic') {
      if (nextReset || interval) throw new Error('Task: unexpected schedule for ' + id);
      return { id, name, type };
    }
    const date = new Date(nextReset + 'T00:00:00Z');
    if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== nextReset)
      throw new Error('Task: expected YYYY-MM-DD for ' + id);
    if (interval && (!/^\d+$/.test(interval) || +interval < 1 || !Number.isSafeInteger(+interval * 86400000)))
      throw new Error('Task: invalid interval for ' + id);
    return { id, name, type, nextReset, interval: interval ? Number(interval) : null };
  });
}
