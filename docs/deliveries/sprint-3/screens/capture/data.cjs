// One made-up week, 4 to 10 January 2027, the same in every picture. Nobody here exists. "node data.cjs" prints it.
const CHIEFS = ['Ana Rocha', 'Nuno Silva', 'Carla Antunes', 'Paulo Teixeira', 'Isabel Moura'];
const DRIVERS = ['Bruno Lopes', 'Duarte Matos', 'João Pinto', 'Tiago Vaz', 'Sérgio Amaral'];
const CREW = ['Marta Reis', 'Filipe Simões', 'Inês Moreira', 'Hugo Faria', 'Sofia Lemos', 'André Sá', 'Rita Nogueira', 'Miguel Couto', 'Helena Dias', 'Pedro Brandão'];
const ME = 'Marta Reis';
const id = (name) => 'm-' + name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replaceAll(' ', '-');
const H = 3_600_000;
const day = (n) => new Date(Date.UTC(2027, 0, 4 + n)).toISOString().slice(0, 10);
const shifts = [];
for (let d = 0; d < 7; d++) {
  for (const night of [false, true]) {
    const from = Date.parse(`${day(d)}T${night ? '20' : '08'}:00:00Z`);
    shifts.push({ id: `${['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'][d]}-${night ? 'n' : 'd'}`, date: day(d), night, from, to: from + 12 * H, who: [] });
  }
}
/** Rest between two shifts: 24 h after a day, 48 h after a night. */
const rested = (a, b) => {
  const [first, then] = a.from < b.from ? [a, b] : [b, a];
  return then.from - first.to >= (first.night ? 48 : 24) * H;
};
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function fill(people, perShift, fixed) {
  for (let attempt = 0; attempt < 20000; attempt++) {
    const of = Object.fromEntries(people.map((name) => [name, [...(fixed[name] ?? [])].map((key) => shifts.find((s) => s.id === key))]));
    const got = shifts.map((shift) => {
      const already = people.filter((name) => of[name].includes(shift));
      const free = people
        .filter((name) => !fixed[name] && of[name].length < 3 && of[name].every((other) => rested(other, shift)))
        .map((name) => [of[name].length + random(), name]).sort((a, b) => a[0] - b[0]).map(([, name]) => name);
      const chosen = [...already, ...free].slice(0, perShift);
      chosen.forEach((name) => already.includes(name) || of[name].push(shift));
      return chosen;
    });
    if (got.every((names) => names.length === perShift)) return got;
  }
  throw new Error('no roster for ' + people[0]);
}
const chiefs = fill(CHIEFS, 1, {});
const drivers = fill(DRIVERS, 1, {});
const crews = fill(CREW, 2, { [ME]: ['tue-n', 'fri-d', 'sun-n'], 'Filipe Simões': ['wed-d', 'sat-d'] });
const NOW = Date.parse('2027-01-05T10:00:00Z'); // Tuesday
shifts.forEach((shift, n) => {
  const late = shift.from - NOW > 72 * H; // Not everyone has answered yet for the end of the week
  const place = (role, name, k) => ({ role, name, presence: late && (n * 3 + k) % 4 === 0 ? 'UNCONFIRMED' : 'COMING' });
  shift.places = [place('CREW_CHIEF', chiefs[n][0], 0), place('DRIVER', drivers[n][0], 1), ...crews[n].map((name, k) => place('CREW_MEMBER', name, 2 + k))];
});
const of = (key) => shifts.find((shift) => shift.id === key);
of('fri-d').places.find((p) => p.name === ME).presence = 'UNCONFIRMED';
of('sun-n').places.find((p) => p.name === ME).presence = 'COMING';
const gone = of('fri-d').places[1].name; // The driver of Friday said they can't come
of('fri-d').places[1] = { role: 'DRIVER' };
const lost = of('sun-d').places[3].name; // And somebody of Sunday
of('sun-d').places[3] = { role: 'CREW_MEMBER' };
const piquetes = shifts.map((shift) => ({
  id: shift.id, dutyDate: shift.date, period: shift.night ? 'NIGHT' : 'DAY',
  startsAt: new Date(shift.from).toISOString().replace('.000', ''), endsAt: new Date(shift.to).toISOString().replace('.000', ''), minimumCrew: 4,
  slots: shift.places.map((p, n) => ({
    id: `${shift.id}-${n}`, role: p.role, status: p.name ? 'FILLED' : 'OPEN', requiresTas: false,
    memberId: p.name ? id(p.name) : null, memberName: p.name ?? null, presenceStatus: p.name ? p.presence : null,
  })),
}));
const members = [
  ...CHIEFS.map((n) => [n, 'PROFESSIONAL', 'CREW_CHIEF']), ...DRIVERS.map((n) => [n, 'PROFESSIONAL', 'DRIVER']), ...CREW.map((n) => [n, 'PROFESSIONAL', 'CREW_MEMBER']),
  ['Rui Barros', 'PROFESSIONAL', 'DRIVER'], ['Vasco Leal', 'PROFESSIONAL', 'DRIVER'], ['Eva Couto', 'VOLUNTEER', 'DRIVER'], ['Gil Nunes', 'VOLUNTEER', 'DRIVER'],
].map(([fullName, serviceType, ...functions]) => ({ id: id(fullName), fullName, serviceType, functions }));
/** What the worker would answer for a driver on Friday, by the same rules. */
const friday = of('fri-d');
const check = members.filter((m) => m.functions.includes('DRIVER')).map((m) => {
  const his = shifts.filter((s) => s.places.some((p) => p.name === m.fullName));
  const rules = [];
  if (m.fullName === gone || m.fullName === 'Gil Nunes') rules.push('RN06');
  if (his.some((s) => !rested(s, friday))) rules.push('RN07');
  if (his.length >= 3) rules.push('RN12');
  if (m.serviceType === 'VOLUNTEER') rules.push('RN14');
  if (m.fullName === 'Gil Nunes') rules.splice(1);
  return { memberId: m.id, name: m.fullName, result: rules.length ? 'INELIGIBLE' : 'ELIGIBLE', rules };
});
module.exports = { piquetes, members, check, shifts, ME, id, gone, lost, NOW };
if (require.main === module) {
  for (const s of shifts) console.log(s.id.padEnd(6), s.places.map((p) => (p.name ?? '--- open ---') + (p.presence === 'UNCONFIRMED' ? ' ?' : '')).join(', '));
  console.log('gone', gone, '| lost', lost); check.forEach((c) => console.log(c.name, c.rules.join(' ') || 'can come'));
  const all = members.map((m) => shifts.filter((s) => s.places.some((p) => p.name === m.fullName)));
  console.log('most shifts', Math.max(...all.map((a) => a.length)), '| rest broken', all.filter((a) => a.some((x) => a.some((y) => x !== y && !rested(x, y)))).length);
}
