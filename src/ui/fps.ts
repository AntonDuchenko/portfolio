import Stats from 'three/addons/libs/stats.module.js';

/* Dev only (app.ts): frames per second, and the longest frame of each second — a single stall hardly
   moves the average, but it is what one sees. Both with their lowest and highest and a graph. */
export function fpsMeter(): (seconds: number) => void {
  const fps = new Stats.Panel('FPS', '#9fd', '#021'), longest = new Stats.Panel('MS MAX', '#fb8', '#210');
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:0;bottom:0;z-index:99;display:flex;opacity:.85;pointer-events:none';
  box.append(fps.dom, longest.dom); document.body.append(box);
  let time = 0, frames = 0, worst = 0;
  return seconds => {
    if (seconds > 5) return;                          // the first frame, a hidden tab
    time += seconds; frames++; worst = Math.max(worst, seconds);
    if (time < 1) return;
    fps.update(frames / time, 150); longest.update(worst * 1000, 60);
    time = 0; frames = 0; worst = 0;
  };
}
