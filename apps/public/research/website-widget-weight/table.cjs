// Medians of results.json, heaviest first. Usage: node table.cjs results.json > table.tsv
const { runs } = JSON.parse(require('node:fs').readFileSync(process.argv[2], 'utf8'));
const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

const loadsByItem = new Map();
for (const r of runs) {
  const item = `${r.group} ${r.name}`;
  loadsByItem.set(item, [...(loadsByItem.get(item) ?? []), r]);
}
const rows = [...loadsByItem.values()].map((loads) => {
  const of = (pick) => median(loads.map(pick));
  const kb = loads.map((r) => r.kb);
  return {
    group: loads[0].group,
    name: loads[0].name,
    kb: of((r) => r.kb),
    range: `${Math.min(...kb)}-${Math.max(...kb)}`,
    wireKb: of((r) => r.wireKb),
    requests: of((r) => r.requests),
    servers: of((r) => r.hosts.length),
    cookies: of((r) => r.cookies.length),
    storageKeys: of((r) => r.storage.length),
    kbAfterClick: loads[0].afterClick ? of((r) => r.afterClick.kb) : '',
    secondPageWireKb: loads[0].secondPageWireKb === undefined ? '' : of((r) => r.secondPageWireKb),
  };
});
rows.sort((a, b) => a.group.localeCompare(b.group) || b.kb - a.kb);
console.log(Object.keys(rows[0]).join('\t'));
for (const row of rows) console.log(Object.values(row).join('\t'));
