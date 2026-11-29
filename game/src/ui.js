// ui.js — the DOM half of the game: top bar (title, challenge buttons,
// yard controls), the left tool/part palette, the budget meter, the hint
// bar and toasts. It calls the handlers main.js gives it and nothing else.

import { PARTS, BUDGET } from './config.js';

const TOOLS = [
  { id: 'move', label: 'Move', hint: 'Drag any part to move it; Q / E rotates the part in your hand in 15° steps. Drag empty sky with Space held (or right mouse) to pan, wheel to zoom.' },
  { id: 'rod', label: 'Rod link', hint: 'Click two parts to join them with a stiff wooden rod.' },
  { id: 'spring', label: 'Spring link', hint: 'Click two parts to join them with a springy coil.' },
  { id: 'ignite', label: 'Ignite', hint: 'Click a rocket or a bomb to light it. Click a balloon to pop it.' },
  { id: 'shove', label: 'Shove', hint: 'Click a part to shove it hard to the right. Great for science.' },
  { id: 'erase', label: 'Erase', hint: 'Click a part to remove it. Terrain and challenge pieces stay.' },
];

export function buildUI(root, handlers) {
  root.innerHTML = `
    <header id="topbar">
      <div class="brand"><strong>GRAVITY&nbsp;YARD</strong><span>build · launch · topple</span></div>
      <nav class="modes">
        <button data-mode="free" class="mode on">Free play</button>
        <button data-mode="topple" class="mode">Topple</button>
        <button data-mode="deliver" class="mode">Deliver</button>
        <button data-mode="jump" class="mode">Gap jump</button>
      </nav>
      <div class="yard-controls">
        <span id="budget" title="Yard budget"></span>
        <button id="gravityBtn" title="Cycle gravity (G)">Gravity: Earth</button>
        <button id="pauseBtn" title="Pause (Space)">Pause</button>
        <button id="boomBtn" title="Detonate every bomb (B)">BOOM</button>
        <button id="clearBtn" title="Remove your parts (C)">Clear</button>
        <button id="resetBtn" title="Reset the scene (R)">Reset</button>
      </div>
    </header>
    <aside id="palette">
      <div class="pal-title">Tools</div>
      <div id="tools"></div>
      <div class="pal-title">Parts <span class="pal-sub">(click, then click the yard)</span></div>
      <div id="parts"></div>
    </aside>
    <div id="toast" class="hidden"></div>
    <footer id="hintbar"></footer>`;

  const toolsEl = root.querySelector('#tools');
  const partsEl = root.querySelector('#parts');
  const toastEl = root.querySelector('#toast');
  const hintEl = root.querySelector('#hintbar');
  const budgetEl = root.querySelector('#budget');
  let toastTimer = 0;

  const ui = {
    tool: 'move', partKind: 'crate',
    budget: () => BUDGET,
    toast(msg, ms = 2400) {
      toastEl.textContent = msg;
      toastEl.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.add('hidden'), ms);
    },
    setHint(msg) { hintEl.textContent = msg; },
    setBudget(spent) {
      budgetEl.textContent = `Budget ${Math.max(0, BUDGET - spent)}/${BUDGET}`;
      budgetEl.classList.toggle('low', BUDGET - spent < 15);
    },
    setMode(mode) {
      root.querySelectorAll('.mode').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    },
    setGravity(label) { root.querySelector('#gravityBtn').textContent = `Gravity: ${label}`; },
    setPaused(p) { root.querySelector('#pauseBtn').textContent = p ? 'Resume' : 'Pause'; },
    selectPart(kind) {
      ui.partKind = kind;
      ui.tool = kind === 'rod' || kind === 'spring' ? kind : 'spawn';
      paintSelection();
      handlers.onTool(ui.tool, kind);
    },
    selectTool(tool) {
      ui.tool = tool;
      paintSelection();
      handlers.onTool(tool, ui.partKind);
    },
    togglePause() { handlers.onPause(); },
    cycleGravity() { handlers.onGravity(); },
    detonateAll() { handlers.onBoom(); },
    reset() { handlers.onReset(); },
    clearDynamic() { handlers.onClear(); },
  };

  function paintSelection() {
    toolsEl.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tool === ui.tool));
    partsEl.querySelectorAll('button').forEach((b) => b.classList.toggle('on',
      b.dataset.kind === ui.partKind && (ui.tool === 'spawn' || ui.tool === b.dataset.kind)));
    const toolDef = TOOLS.find((t) => t.id === ui.tool);
    if (toolDef) ui.setHint(toolDef.hint);
  }

  for (const t of TOOLS) {
    const b = document.createElement('button');
    b.dataset.tool = t.id; b.textContent = t.label;
    b.addEventListener('click', () => ui.selectTool(t.id));
    toolsEl.appendChild(b);
  }
  PARTS.forEach((p, i) => {
    const b = document.createElement('button');
    b.dataset.kind = p.kind;
    b.innerHTML = `<span>${p.label}</span><em>${p.cost}</em>`;
    b.title = `${p.label} — costs ${p.cost} budget (key ${i + 1})`;
    b.addEventListener('click', () => ui.selectPart(p.kind));
    partsEl.appendChild(b);
  });
  root.querySelectorAll('.mode').forEach((b) =>
    b.addEventListener('click', () => handlers.onMode(b.dataset.mode)));
  root.querySelector('#gravityBtn').addEventListener('click', () => handlers.onGravity());
  root.querySelector('#pauseBtn').addEventListener('click', () => handlers.onPause());
  root.querySelector('#boomBtn').addEventListener('click', () => handlers.onBoom());
  root.querySelector('#clearBtn').addEventListener('click', () => handlers.onClear());
  root.querySelector('#resetBtn').addEventListener('click', () => handlers.onReset());

  paintSelection();
  ui.setBudget(0);
  return ui;
}
