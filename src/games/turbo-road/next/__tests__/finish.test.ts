/* Every drive ends, however it is driven. DRIVE_REPORT=1 prints the balance. */
import { careful, drive, LEVELS, weaving } from '../simDrivers';

it.each([
  ['no steering at all', () => 0],
  ['wild weaving', weaving],
  ['careful driving', careful],
  ['the wheel held to one side', () => 4],
])('finishes all 100 levels with %s', (_, driver) => {
  for (const level of LEVELS) {
    const { w, seconds } = drive(level, driver);
    expect(w.phase).toBe('finished');
    expect(seconds).toBeLessThan(75);
  }
});

if (process.env.DRIVE_REPORT) {
  it('report', () => {
    const rows: string[] = [];
    for (const [name, d] of [['careful', careful], ['never steers', () => 0], ['weaves', weaving]] as const) {
      const all = LEVELS.map((l) => drive(l, d));
      const avg = (f: (r: (typeof all)[number]) => number) => (all.reduce((a, r) => a + f(r), 0) / all.length).toFixed(1);
      rows.push(`${name}: places ${[1, 2, 3].map((p) => all.filter((r) => r.w.place === p).length).join('/')} hits ${avg((r) => r.w.hits)} bumps ${avg((r) => r.events.filter((e) => e === 'bump').length)} coins ${avg((r) => r.w.coins)} seconds ${avg((r) => r.seconds)}`);
    }
    console.log(rows.join('\n'));
  });
}
