// A keyboard-only solution. Distances are multiples of one physics step.
// Each jump gets time to land, including the two tight turnarounds.
export async function play(send, checkpoint = () => {}) {
  const x = [58,118];
  async function go(i,target,jump=false) {
    const delta = target-x[i];
    await send(i,Math.sign(delta),Math.abs(delta)/2,jump);
    x[i]=target;
  }
  await send(2,1,20,false);
  x[0]+=40; x[1]+=40;
  await go(0,354);
  await go(1,500,true);
  await go(1,600,true);
  await checkpoint('first');
  async function climb(i,right) {
    await go(i,right?870:130);
    await go(i,right?954:46,true);
    await go(i,right?806:194,true);
  }
  await go(1,810);
  await climb(1,true);
  await go(1,634);
  await go(0,650);
  await go(0,808,true);
  await climb(0,true);
  await go(0,802);
  await go(0,436,true);
  await checkpoint('second');
  for (const i of [0,1]) {
    await go(i,420);
    await go(i,194,true);
    await climb(i,false);
    await go(i,364,!!i);
    if (i) await go(i,598);
  }
  await checkpoint('third');
  for (const i of [0,1]) {
    if (!i) await go(i,414);
    await go(i,710,!i);
    await go(i,870,true);
    await climb(i,true);
    await go(i,686);
    await go(i,486,true);
    await go(i,312,!!i);
    await go(i,i?136:56,!i);
    await checkpoint(i?'both':'one');
  }
}
