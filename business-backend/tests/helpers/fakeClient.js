/**
 * Stand-in for a pg client inside a transaction. Records every statement and
 * answers with the first matching rule: [regex, rows | (params, sql) => rows | Error].
 */
function fakeClient(rules = []) {
  const log = [];
  return {
    log,
    sqls: () => log.map((l) => l.sql),
    find: (re) => log.filter((l) => re.test(l.sql)),
    release: jest.fn(),
    async query(sql, params) {
      const text = String(sql).replace(/\s+/g, ' ').trim();
      log.push({ sql: text, params });
      const rule = rules.find(([re]) => re.test(text));
      if (!rule) return { rows: [], rowCount: 0 };
      const answer = typeof rule[1] === 'function' ? rule[1](params, text) : rule[1];
      if (answer instanceof Error) throw answer;
      return { rows: answer, rowCount: answer.length };
    },
  };
}

module.exports = { fakeClient };
