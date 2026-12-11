// ============================================================
//  블랙홀 시뮬레이션
//
//  [조작 단계] 도시 → 지구 → 태양계
//    도시: 사람·자동차·건물·산을 삼키며 지구 표면이 내려다보일 때까지 커진다 (js/citysim.js)
//    지구·태양계: 실제 물리로 계산하는 우주 시뮬레이터 (js/earthsim.js, js/solarsim.js)
//    '블랙홀 실험실'을 고르면 도시·지구를 건너뛰고 태양계부터 바로 시작한다.
//
//  [미니게임] 블랙홀 피하기: 우주인이 되어 장애물과 블랙홀을 피해 우주 끝까지 (js/escapegame.js)
//
//  [영상 단계] 우리 은하 → 우주 → 멀티버스 → 빅뱅 → 엔딩
//    태양을 삼킨 뒤부터는 블랙홀이 스스로 모든 것을 삼킨다.
// ============================================================


// ===== 0. 캔버스 =====
const canvas = document.getElementById("sim");
const ctx = canvas.getContext("2d");

let width, height;        // 화면 크기
let centerX, centerY;     // 화면 중심
let unit;                 // 화면의 짧은 쪽 길이 (크기 기준)
let vignette = null;      // 화면 가장자리를 어둡게 하는 그라디언트

function resize() {
  const dpr = window.devicePixelRatio || 1;
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = width + "px";
  canvas.style.height = height + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  centerX = width / 2;
  centerY = height / 2;
  unit = Math.max(1, Math.min(width, height));   // 창 크기가 잠깐 0이어도 0으로 나누지 않게

  buildSpaceBg();
  vignette = ctx.createRadialGradient(centerX, centerY, unit * 0.35, centerX, centerY, Math.hypot(width, height) / 2);
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, "rgba(0, 0, 0, 0.5)");

}


// ===== 1. 도우미 함수 =====
function rand(min, max) { return min + Math.random() * (max - min); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
function maxDist() { return Math.hypot(width, height) / 2 + 40; }

// 접기 버튼: 펼쳤을 때는 글자 버튼, 접었을 때는 이름표가 달린 떠 있는 행성 (css의 .orb-btn)
function setFoldButton(btn, folded, icon, name, openText) {
  btn.classList.toggle("orb-btn", folded);
  btn.innerHTML = folded
    ? `<span class="orb">${icon}</span><span class="orb-name">${name}</span>`
    : `${icon} ${openText}`;
  btn.title = folded ? "누르면 펼쳐져요" : "누르면 접혀요";
  btn.setAttribute("aria-expanded", String(!folded));
}

function bigKorean(n) {
  if (n >= 1e12) return (n / 1e12).toFixed(1) + "조";
  if (n >= 1e8) return (n / 1e8).toFixed(1) + "억";
  if (n >= 1e4) return (n / 1e4).toFixed(1) + "만";
  return Math.round(n).toLocaleString();
}

function formatLength(m) {
  if (m < 1) return (m * 100).toFixed(0) + " cm";
  if (m < 1000) return m.toFixed(m < 10 ? 1 : 0) + " m";
  if (m < 1.496e10) return Math.round(m / 1000).toLocaleString() + " km";
  if (m < 9.461e14) {
    const au = m / 1.496e11;
    return (au < 100 ? au.toFixed(1) : Math.round(au).toLocaleString()) + " AU";
  }
  const ly = m / 9.461e15;
  if (ly < 10) return ly.toFixed(1) + " 광년";
  return bigKorean(ly) + " 광년";
}

function formatTime(sec) {
  return String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(Math.floor(sec % 60)).padStart(2, "0");
}


// ===== 2. 상태 =====
const state = {
  mode: "setup",      // setup, play, levelup, cine, cineTransition, void, bigbang, ending
  level: 0,           // 조작 단계 번호 (0 도시, 1 지구, 2 태양계)
  cine: 0,            // 영상 단계 번호 (0 은하, 1 우주, 2 멀티버스)
  speed: 1,
  paused: false,
  sound: true,
  elapsed: 0,
  timer: 0,
  eaten: 0,           // 영상 단계: 이번 단계에서 삼킨 개수
  total: 0,
  fromR: 0,
  script: 0,
  trans: null         // 레벨업 전환 정보
};

// mode: "play" 블랙홀 성장기(도시부터), "observe" 블랙홀 실험실(태양계부터), "game" 미니게임 블랙홀 피하기
const settings = { name: "", mode: "play" };

// 블랙홀: 단계 사이를 넘어갈 때는 화면 가운데 기준 위치(x, y)와 반지름 r, 영상 단계에서는 화면 반지름 sr
const hole = { x: 0, y: 0, r: 0, sr: 0, flash: 0, startR: 0 };
const SOLAR_TILT = 0.42;  // 태양계 공전 궤도를 비스듬히 본 정도

let cineObjects = [];     // 영상 단계의 물체들
let eatenTotals = [];     // 단계별 삼킨 양 (0~2 조작, 3~5 영상)

const fx = { shake: 0, rings: [], debris: [], jet: 0 };

// 지금 블랙홀이 화면 어디에 얼마나 크게 보이는지
function holeScreen() {
  if (state.mode === "cine" || state.mode === "cineTransition" || state.mode === "void") {
    return { x: centerX, y: centerY, r: hole.sr };
  }
  if (state.mode === "play") return LEVELS[state.level].sim().holeScreen();
  return { x: centerX + hole.x, y: centerY + hole.y, r: hole.r };
}


// ===== 3. 단계 정의 =====
// 조작 단계는 저마다 다른 파일의 시뮬레이터가 맡는다 (js/citysim.js, js/earthsim.js, js/solarsim.js)
const LEVELS = [
  {
    key: "city", type: "sim", title: "도시", sim: () => citySim,
    label: "사람·자동차·건물·산",
    intro: "도시 한복판에 블랙홀이 떨어졌습니다. 작은 것부터 삼키며 키워 보세요.",
    done: "도시도, 산맥도 사라졌습니다. 이제 지구 차례입니다.",
    hint: "🖱️ 마우스(손가락)로 블랙홀 움직이기 · 휠: 확대/축소",
    realSize: () => citySim.radiusMeters()
  },
  // sim은 다른 파일에 있어서 함수로 나중에 꺼낸다
  {
    key: "earth", type: "sim", title: "지구", sim: () => earthSim,
    label: "지구",
    intro: "도시를 삼킨 블랙홀이 이제 지구 속으로 들어갑니다.",
    done: "지구를 삼킨 블랙홀이 태양계로 나아갑니다...",
    hint: "🖱️ 마우스 휠로 확대·축소해 보세요",
    realSize: () => earthSim.radiusMeters()
  },
  {
    key: "solar", type: "sim", title: "태양계", sim: () => solarSim,
    label: "태양계 천체",
    intro: "블랙홀의 질량을 고르고, 화면을 끌어서 던져 보세요. 실제 중력 법칙으로 계산됩니다.",
    done: "블랙홀은 계속 자라며, 이제 은하 전체를 향합니다...",
    hint: "🖱️ 끌어서 블랙홀 던지기 · 휠: 확대/축소 · ⌨️ 방향키: 시점 회전",
    // 사건의 지평선 반지름 = 2.95 km × (태양 질량 대비)
    realSize: () => solarSim.radiusMeters()
  }
];

// 영상 단계 (자동 진행)
const galaxySprites = [];
function makeGalaxySprite(hue) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const glow = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  glow.addColorStop(0, `hsla(${hue}, 80%, 85%, 0.9)`);
  glow.addColorStop(0.25, `hsla(${hue}, 70%, 60%, 0.25)`);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, 64, 64);
  g.translate(32, 32);
  for (let i = 0; i < 260; i++) {
    const t = Math.random();
    const a = (i % 2) * Math.PI + t * 5 + rand(-0.4, 0.4);
    g.fillStyle = `hsla(${hue + rand(-20, 20)}, 80%, ${rand(70, 95)}%, ${0.9 - t * 0.6})`;
    g.fillRect(Math.cos(a) * t * 29, Math.sin(a) * t * 29 * 0.55, 1.3, 1.3);
  }
  return c;
}
[30, 200, 280, 330, 50].forEach(h => galaxySprites.push(makeGalaxySprite(h)));

function makeCine(props) {
  return Object.assign({
    kind: "dot", angle: rand(0, Math.PI * 2), dist: rand(unit * 0.12, maxDist()),
    vel: 0, size: 2, rot: rand(0, 6), spin: rand(-0.5, 0.5), alpha: 0, value: 1, big: false
  }, props);
}

function makeBubble(size) {
  const dots = [];
  for (let i = 0; i < 8; i++) {
    const a = rand(0, 6.28), r = rand(0, 0.65);
    dots.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return makeCine({ kind: "bubble", size, hue: rand(0, 360), dots, big: true });
}

const CINE = [
  {
    title: "우리 은하", label: "별", sizeLog: 20.98, fromLog: 12.7,
    intro: "수천억 개의 별이 블랙홀을 향해 쏟아져 들어옵니다.",
    done: "우리 은하가 사라졌습니다.",
    weight: 2e11 / 1600,
    format(n) { return "약 " + bigKorean(n * this.weight) + "개"; },
    create() {
      const list = [];
      const md = maxDist(), inner = unit * 0.06;
      for (let i = 0; i < 1600; i++) {
        const dist = inner + Math.pow(Math.random(), 0.8) * (md - inner);
        const angle = (i % 2) * Math.PI + Math.log(dist / (unit * 0.05)) * 2.2 + rand(-0.35, 0.35);
        const warm = Math.random() < 0.7;
        list.push(makeCine({ dist, angle, size: rand(1, 2.3), color: warm ? `hsl(40, 100%, ${rand(75, 92)}%)` : `hsl(210, 100%, ${rand(75, 90)}%)` }));
      }
      return list;
    }
  },
  {
    title: "우주", label: "은하", sizeLog: 26.9,
    intro: "이제 은하들이 블랙홀을 향해 떨어집니다.",
    done: "관측 가능한 우주 전체가 사라졌습니다.",
    weight: 2e12 / 70,
    format(n) { return "약 " + bigKorean(n * this.weight) + "개"; },
    create() {
      const list = [];
      for (let i = 0; i < 70; i++) list.push(makeCine({ kind: "galaxy", sprite: pick(galaxySprites), size: rand(14, 34) * unit / 800 }));
      for (let i = 0; i < 300; i++) list.push(makeCine({ size: rand(0.8, 1.6), color: "rgba(200, 210, 255, 0.6)", value: 0 }));
      return list;
    }
  },
  {
    title: "멀티버스", label: "다른 우주", sizeLog: 40, multiverse: true,
    intro: "우리 우주 바깥, 수많은 다른 우주들이 보이기 시작합니다...",
    done: "모든 우주가 하나로 빨려 들어갔습니다.",
    format: n => n + "개",
    create() {
      const list = [];
      for (let i = 0; i < 22; i++) list.push(makeBubble(rand(18, 46) * unit / 800));
      return list;
    }
  }
];
const TOTAL_STAGES = LEVELS.length + CINE.length;
const CINE_START_R = 0.025, CINE_END_R = 0.11;


// ===== 4. 배경 =====
let bgStars = [];
function createBgStar(fromEdge) {
  const md = maxDist();
  return { angle: rand(0, 6.28), dist: fromEdge ? rand(md * 0.75, md) : rand(unit * 0.05, md), vel: 0, size: rand(0.3, 1.6), tw: rand(0, 6.28) };
}
function resetBgStars() {
  bgStars = [];
  for (let i = 0; i < 320; i++) bgStars.push(createBgStar(false));
}

// 은하수와 성운이 있는 우주 배경 그림. 한 번만 그려 두고 매 프레임 그대로 붙인다
let spaceBg = null;
function buildSpaceBg() {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  const g = c.getContext("2d");
  g.fillStyle = "#02030a";
  g.fillRect(0, 0, c.width, c.height);

  // 은하수 띠: 물결치며 가로지른다. 시점을 돌릴 때 그림을 옆으로 이어 붙이므로
  // 왼쪽 끝과 오른쪽 끝의 높이가 같아야 한다 (사인 곡선 한 주기)
  const spread = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;   // 가운데에 몰리는 난수
  const onBand = (w) => {
    const t = Math.random(), off = spread() * w;
    return { x: t * width, y: height * (0.5 + 0.22 * Math.sin(t * Math.PI * 2 + 1)) + off, off };
  };
  // 가장자리에 걸친 빛은 반대쪽 끝에도 그려서 이음매가 보이지 않게 한다
  const blob = (x, y, r, rgb, a) => {
    for (const shift of [-width, 0, width]) {
      const bx = x + shift;
      if (bx + r < 0 || bx - r > width) continue;
      const gr = g.createRadialGradient(bx, y, 0, bx, y, r);
      gr.addColorStop(0, `rgba(${rgb}, ${a})`);
      gr.addColorStop(1, `rgba(${rgb}, 0)`);
      g.fillStyle = gr;
      g.fillRect(bx - r, y - r, r * 2, r * 2);
    }
  };

  // 빛나는 성운 (빛을 더하는 방식으로 겹쳐서 부드럽게)
  g.globalCompositeOperation = "lighter";
  const cols = ["60, 90, 170", "110, 70, 150", "40, 60, 120", "150, 90, 60"];
  for (let i = 0; i < 260; i++) {
    const p = onBand(unit * 0.16);
    const warm = Math.abs(p.off) < unit * 0.05 && Math.random() < 0.5;
    blob(p.x, p.y, rand(unit * 0.05, unit * 0.22), warm ? "190, 120, 70" : pick(cols), rand(0.02, 0.06));
  }
  // 은하수 가운데의 어두운 먼지 띠
  g.globalCompositeOperation = "source-over";
  for (let i = 0; i < 60; i++) {
    const p = onBand(unit * 0.04);
    blob(p.x, p.y, rand(unit * 0.03, unit * 0.1), "2, 3, 10", 0.35);
  }
  // 작은 별 (은하수 쪽에 많이), 색도 조금씩 다르게
  g.globalCompositeOperation = "lighter";
  const starCols = ["255, 255, 255", "255, 255, 255", "190, 210, 255", "255, 220, 180", "255, 190, 150"];
  for (let i = 0; i < 2600; i++) {
    const p = Math.random() < 0.6 ? onBand(unit * 0.2) : { x: rand(0, width), y: rand(0, height) };
    const s = Math.random() < 0.93 ? rand(0.4, 1.1) : rand(1.1, 1.9);
    g.fillStyle = `rgba(${pick(starCols)}, ${rand(0.25, 0.9)})`;
    g.fillRect(p.x, p.y, s, s);
  }
  // 밝은 별: 빛 번짐과 십자 모양 빛줄기
  for (let i = 0; i < 22; i++) {
    const x = rand(0, width), y = rand(0, height), r = rand(5, 14), rgb = pick(starCols);
    blob(x, y, r, rgb, 0.55);
    blob(x, y, r * 0.25, "255, 255, 255", 1);
    g.strokeStyle = `rgba(${rgb}, 0.3)`;
    g.lineWidth = 0.6;
    g.beginPath();
    g.moveTo(x - r * 2, y); g.lineTo(x + r * 2, y);
    g.moveTo(x, y - r * 2); g.lineTo(x, y + r * 2);
    g.stroke();
  }
  spaceBg = c;
}

function drawSpace(alpha) {
  if (alpha < 0.01) return;

  // 성운 배경: 모든 것을 삼킨 뒤(void)에는 서서히 사라지고, 빅뱅 뒤에는 없다
  let bgAlpha = alpha;
  if (state.mode === "void") bgAlpha *= 1 - clamp(state.timer / 6, 0, 1);
  if (state.mode === "bigbang" || state.mode === "ending") bgAlpha = 0;
  if (spaceBg && bgAlpha > 0.01) {
    ctx.globalAlpha = bgAlpha;
    ctx.drawImage(spaceBg, 0, 0, width, height);
    ctx.globalAlpha = 1;
  }

  const warp = state.mode === "cineTransition" ? Math.sin(Math.PI * clamp(state.timer / 2.2, 0, 1)) : 0;
  for (const s of bgStars) {
    const cos = Math.cos(s.angle), sin = Math.sin(s.angle);
    const x = centerX + cos * s.dist, y = centerY + sin * s.dist;
    const a = (0.5 + Math.sin(s.tw) * 0.3) * alpha;
    const len = Math.min(40, s.vel * 0.05) + warp * s.dist * 0.12;
    if (len > 0.8) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${a})`;
      ctx.lineWidth = s.size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + cos * len, y + sin * len);
      ctx.stroke();
    } else {
      ctx.fillStyle = `rgba(255, 255, 255, ${a})`;
      ctx.fillRect(x, y, s.size, s.size);
    }
  }
}

// ===== 5. 블랙홀 그리기 =====
const disk = [];
for (let i = 0; i < 900; i++) disk.push({ angle: rand(0, 6.28), t: Math.pow(Math.random(), 1.6), size: rand(0.6, 2) });

function diskColor(t, alpha) { return `hsla(${40 - t * 25}, 100%, ${88 - t * 42}%, ${alpha})`; }
function updateDisk(dt) {
  for (const p of disk) p.angle += (0.7 / Math.pow(0.35 + p.t, 1.5)) * dt;
  diskSpin += dt * 0.9;
}

// 소용돌이치는 원반 그림: 휘감기는 빛줄기 수천 개를 미리 그려 두고, 돌리고 눕혀서 쓴다
let diskSpin = 0;
const diskTex = (function () {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  g.translate(S / 2, S / 2);
  g.globalCompositeOperation = "lighter";
  g.lineCap = "round";
  // 은은한 빛 바탕
  const base = g.createRadialGradient(0, 0, S * 0.13, 0, 0, S * 0.5);
  base.addColorStop(0, "rgba(255, 230, 180, 0.4)");
  base.addColorStop(0.3, "rgba(255, 140, 50, 0.16)");
  base.addColorStop(1, "rgba(120, 30, 0, 0)");
  g.fillStyle = base;
  g.beginPath();
  g.arc(0, 0, S * 0.5, 0, Math.PI * 2);
  g.fill();
  // 빛줄기: 안쪽은 하얗고 짧게 휘감기고, 바깥쪽은 붉고 길게
  for (let i = 0; i < 1500; i++) {
    const t = Math.pow(Math.random(), 1.5);
    const r = S * 0.5 * (0.3 + t * 0.68);
    const a0 = rand(0, Math.PI * 2);
    g.strokeStyle = `hsla(${42 - t * 30}, 100%, ${86 - t * 48}%, ${rand(0.05, 0.3) * (1 - t * 0.5)})`;
    g.lineWidth = rand(0.5, 2.2);
    g.beginPath();
    g.arc(0, 0, r, a0, a0 + rand(0.25, 1.3) * (1 - t * 0.4));
    g.stroke();
  }
  return c;
})();

// 원반의 뒤쪽 절반 또는 앞쪽 절반을 비스듬히 눕혀서 그린다
function drawDiskTex(h, frontSide) {
  if (h.r < 5) return;
  const half = h.r * 4.2;   // 그림 안쪽 가장자리가 블랙홀 바로 바깥에 오도록
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.scale(1, 0.2);
  ctx.beginPath();
  ctx.rect(-half, frontSide ? 0 : -half, half * 2, half);
  ctx.clip();
  ctx.rotate(diskSpin);
  ctx.drawImage(diskTex, -half, -half, half * 2, half * 2);
  ctx.restore();
}

function drawDisk(h, frontSide) {
  const inner = h.r * 1.35, outer = h.r * 3.3;
  for (const p of disk) {
    if ((Math.sin(p.angle) >= 0) !== frontSide) continue;
    const r = inner + p.t * (outer - inner);
    ctx.fillStyle = diskColor(p.t, 0.9 - p.t * 0.6);
    const sz = Math.max(0.6, Math.min(p.size, h.r * 0.3));
    ctx.fillRect(h.x + Math.cos(p.angle) * r, h.y + Math.sin(p.angle) * r * 0.2, sz, sz);
  }
}

function drawHole(h) {
  if (h.r < 0.3) return;
  // 주변의 빛 (삼키면 번쩍)
  const glow = ctx.createRadialGradient(h.x, h.y, h.r, h.x, h.y, h.r * 4.5);
  glow.addColorStop(0, `rgba(255, 140, 50, ${0.25 + hole.flash * 0.35})`);
  glow.addColorStop(0.4, `rgba(255, 90, 30, ${0.07 + hole.flash * 0.1})`);
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(h.x, h.y, h.r * 4.5, 0, Math.PI * 2);
  ctx.fill();

  // 제트
  if (fx.jet > 0.01) {
    const flicker = 0.75 + Math.sin(state.timer * 13) * 0.1 + Math.random() * 0.15;
    const len = h.r * 7 * fx.jet, w = h.r * 0.35;
    ctx.globalCompositeOperation = "lighter";
    for (const side of [-1, 1]) {
      const g = ctx.createLinearGradient(h.x, h.y, h.x, h.y + side * len);
      g.addColorStop(0, `rgba(190, 215, 255, ${0.55 * fx.jet * flicker})`);
      g.addColorStop(1, "rgba(120, 160, 255, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(h.x - w, h.y);
      ctx.lineTo(h.x - w * 0.15, h.y + side * len);
      ctx.lineTo(h.x + w * 0.15, h.y + side * len);
      ctx.lineTo(h.x + w, h.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.globalCompositeOperation = "lighter";
  drawDiskTex(h, false);
  drawDisk(h, false);
  for (const p of disk) {   // 휘어진 빛 고리
    const r = h.r * (1.04 + p.t * 0.35);
    ctx.fillStyle = diskColor(p.t, 0.35 - p.t * 0.25);
    ctx.fillRect(h.x + Math.cos(p.angle) * r, h.y + Math.sin(p.angle) * r, 1, 1);
  }
  ctx.globalCompositeOperation = "source-over";

  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(255, 220, 170, ${0.6 + hole.flash * 0.4})`;
  ctx.lineWidth = 1.5;
  ctx.shadowColor = "rgba(255, 170, 90, 0.9)";
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(h.x, h.y, h.r * 1.02, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.globalCompositeOperation = "lighter";
  drawDiskTex(h, true);
  drawDisk(h, true);
  ctx.globalCompositeOperation = "source-over";
}

// 블랙홀이 끌어당기는 범위를 점선 원으로 표시

function levelProgress() { return LEVELS[state.level].sim().progress(); }


// ===== 6. 영상 단계 (자동 진행) =====
function cineProgress() { return state.total > 0 ? state.eaten / state.total : 0; }

function updateCine(dt) {
  const strength = unit * 0.4 * (1 + state.timer * 0.08);
  const reach = Math.max(hole.sr, unit * 0.05);
  for (let i = cineObjects.length - 1; i >= 0; i--) {
    const o = cineObjects[i];
    o.alpha = Math.min(1, o.alpha + dt * 1.2);
    o.vel += strength * reach * reach / (o.dist * o.dist) * dt;
    o.dist -= o.vel * dt;
    o.rot += o.spin * Math.min(o.vel / 150, 4) * dt;
    if (o.dist <= hole.sr) {
      state.eaten++;
      eatenTotals[LEVELS.length + state.cine] += o.value;
      eatenDirty = true;
      hole.flash = Math.max(hole.flash, o.big ? 1 : 0.25);
      if (o.big) { thump(); shake(6); addRing({ x: centerX, y: centerY, r: hole.sr }, 0.6); }
      cineObjects.splice(i, 1);
    }
  }
}

function drawCine() {
  for (const o of cineObjects) {
    const x = centerX + Math.cos(o.angle) * o.dist;
    const y = centerY + Math.sin(o.angle) * o.dist;
    const near = clamp(1 - (o.dist - hole.sr) / (hole.sr * 2.5 + 20), 0, 1);
    const s = o.size;
    ctx.save();
    ctx.globalAlpha = o.alpha * (1 - near * 0.4);
    ctx.translate(x, y);
    ctx.rotate(o.angle);
    ctx.scale(1 + near * 2.2, 1 - near * 0.55);
    ctx.rotate(-o.angle + o.rot);
    if (o.kind === "dot") {
      ctx.fillStyle = o.color;
      ctx.fillRect(-s / 2, -s / 2, s, s);
    } else if (o.kind === "galaxy") {
      ctx.drawImage(o.sprite, -s, -s, s * 2, s * 2);
    } else if (o.kind === "bubble") {
      const g = ctx.createRadialGradient(0, 0, s * 0.2, 0, 0, s);
      g.addColorStop(0, `hsla(${o.hue}, 80%, 60%, 0.05)`);
      g.addColorStop(1, `hsla(${o.hue}, 90%, 65%, 0.3)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, s, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `hsla(${o.hue}, 100%, 78%, 0.75)`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = `hsla(${o.hue + 40}, 100%, 88%, 0.9)`;
      for (const d of o.dots) ctx.fillRect(d.x * s, d.y * s, 1.6, 1.6);
    }
    ctx.restore();
  }
}


// ===== 7. 연출 효과 =====
function shake(power) { fx.shake = Math.max(fx.shake, power); }

function addRing(h, power) {
  fx.rings.push({ x: h.x, y: h.y, r: h.r * 1.05, speed: 180 + power * 220, life: 1, width: 1.5 + power * 2 });
}

function addDebris(h, count) {
  for (let i = 0; i < count; i++) {
    fx.debris.push({ angle: rand(0, 6.28), dist: h.r * rand(1.05, 1.5), r: h.r, life: 1, size: rand(1, 2.5), hue: rand(20, 45) });
  }
}

function updateFx(dt) {
  fx.shake = Math.max(0, fx.shake - dt * 25);
  for (let i = fx.rings.length - 1; i >= 0; i--) {
    const g = fx.rings[i];
    g.r += g.speed * dt;
    g.life -= dt * 0.8;
    if (g.life <= 0) fx.rings.splice(i, 1);
  }
  for (let i = fx.debris.length - 1; i >= 0; i--) {
    const d = fx.debris[i];
    d.angle += (4 + 60 / Math.max(d.dist, 5)) * dt;
    d.dist = Math.max(d.r * 0.9, d.dist - d.r * 0.6 * dt);
    d.life -= dt * 1.3;
    if (d.life <= 0) fx.debris.splice(i, 1);
  }
  // 제트는 태양계부터
  const jetTarget = state.mode === "play" && LEVELS[state.level].key === "solar" ? 0.35
    : (state.mode === "cine" || state.mode === "cineTransition") ? 0.5 + state.cine * 0.2 : 0;
  fx.jet += (jetTarget - fx.jet) * Math.min(1, dt * 0.8);
}

function drawFx() {
  const h = holeScreen();
  ctx.globalCompositeOperation = "lighter";
  for (const d of fx.debris) {
    ctx.fillStyle = `hsla(${d.hue}, 100%, 75%, ${d.life})`;
    ctx.fillRect(h.x + Math.cos(d.angle) * d.dist, h.y + Math.sin(d.angle) * d.dist * 0.3, d.size, d.size);
  }
  for (const g of fx.rings) {
    ctx.strokeStyle = `rgba(255, 210, 160, ${g.life * 0.55})`;
    ctx.lineWidth = g.width * g.life + 0.5;
    ctx.beginPath();
    ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = "source-over";
}


// ===== 8. 빅뱅 =====
let bangParticles = [];
let bangFlash = 0;

function updateBang(dt) {
  for (const p of bangParticles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - dt * 0.7;
    p.vy *= 1 - dt * 0.7;
  }
  bangFlash = Math.max(0, bangFlash - dt * 0.5);
}

function drawBang() {
  ctx.globalCompositeOperation = "lighter";
  for (const p of bangParticles) {
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, p.size, p.size);
  }
  ctx.globalCompositeOperation = "source-over";
  if (bangFlash > 0) {
    ctx.fillStyle = `rgba(255, 250, 240, ${bangFlash})`;
    ctx.fillRect(0, 0, width, height);
  }
}


// ===== 9. 소리 (Web Audio API) =====
let audio = null;

function initAudio() {
  if (audio) return;
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const master = ac.createGain();
    master.gain.value = 0;
    master.connect(ac.destination);
    const osc1 = ac.createOscillator();
    osc1.type = "sine";
    osc1.frequency.value = 55;
    osc1.connect(master);
    const osc2 = ac.createOscillator();
    osc2.type = "sawtooth";
    osc2.frequency.value = 55.6;
    const filter = ac.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 220;
    const g2 = ac.createGain();
    g2.gain.value = 0.18;
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(master);
    const lfo = ac.createOscillator();
    lfo.frequency.value = 0.12;
    const lfoGain = ac.createGain();
    lfoGain.gain.value = 90;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    osc1.start();
    osc2.start();
    lfo.start();
    audio = { ac, master, osc1, osc2 };
  } catch (err) {
    audio = null;
  }
}

function setVolume(level) {
  if (!audio) return;
  const t = audio.ac.currentTime;
  audio.master.gain.cancelScheduledValues(t);
  audio.master.gain.setTargetAtTime(state.sound ? level : 0, t, 0.6);
}

function setPitch(level) {
  if (!audio) return;
  const t = audio.ac.currentTime;
  const f = 58 - level * 4;
  audio.osc1.frequency.setTargetAtTime(f, t, 1.5);
  audio.osc2.frequency.setTargetAtTime(f * 1.01, t, 1.5);
}

function thump(power = 1) {
  if (!audio || !state.sound) return;
  const ac = audio.ac, t = ac.currentTime;
  const o = ac.createOscillator(), g = ac.createGain();
  o.frequency.setValueAtTime(95, t);
  o.frequency.exponentialRampToValueAtTime(28, t + 0.7 * power);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5 * Math.min(power, 1.5), t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9 * power);
  o.connect(g);
  g.connect(ac.destination);
  o.start(t);
  o.stop(t + 1 * power);
}

// 작은 것을 삼킬 때 '뽁' 소리
function pop() {
  if (!audio || !state.sound) return;
  const ac = audio.ac, t = ac.currentTime;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(rand(500, 700), t);
  o.frequency.exponentialRampToValueAtTime(120, t + 0.12);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
  o.connect(g);
  g.connect(ac.destination);
  o.start(t);
  o.stop(t + 0.2);
}

function boom() {
  if (!audio || !state.sound) return;
  const ac = audio.ac, t = ac.currentTime;
  const len = ac.sampleRate * 3;
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(3000, t);
  filter.frequency.exponentialRampToValueAtTime(100, t + 3);
  const g = ac.createGain();
  g.gain.value = 0.6;
  src.connect(filter);
  filter.connect(g);
  g.connect(ac.destination);
  src.start(t);
  thump(2.5);
}


// ===== 10. 화면 글자 (해설, 단계 제목, 계기판) =====
const narrationEl = document.getElementById("narration");
let narrTyping = null, narrHide = null;

function narrate(text, holdMs = 2600) {
  clearInterval(narrTyping);
  clearTimeout(narrHide);
  narrationEl.textContent = "";
  narrationEl.classList.add("show");
  let i = 0;
  narrTyping = setInterval(function () {
    i++;
    narrationEl.textContent = text.slice(0, i);
    if (i >= text.length) {
      clearInterval(narrTyping);
      narrHide = setTimeout(() => narrationEl.classList.remove("show"), holdMs);
    }
  }, 40);
}

const stageTitleEl = document.getElementById("stageTitle");
let titleHide = null;
function showTitle(small, big) {
  document.getElementById("stageTitleSmall").textContent = small;
  document.getElementById("stageTitleBig").textContent = big;
  stageTitleEl.classList.add("show");
  clearTimeout(titleHide);
  titleHide = setTimeout(() => stageTitleEl.classList.remove("show"), 2400);
}

const hudEl = document.getElementById("hud");
const hudName = document.getElementById("hudName");
const hudPlace = document.getElementById("hudPlace");
const hudStage = document.getElementById("hudStage");
const hudSize = document.getElementById("hudSize");
const hudTime = document.getElementById("hudTime");
const hintEl = document.getElementById("hint");
const progressBar = document.getElementById("progressBar");   // 미니게임에서만 쓴다
let eatenDirty = true;
let hudTimer = 0;

function currentSizeText() {
  if (state.mode === "void" || state.mode === "bigbang") return "측정 불가";
  if (state.mode === "cine" || state.mode === "cineTransition") {
    const c = CINE[state.cine];
    if (c.multiverse) {
      let digits = "";
      for (let i = 0; i < 6; i++) digits += Math.floor(Math.random() * 10);
      return digits.slice(0, 2) + "?" + digits.slice(2, 4) + "?? 광년";
    }
    const from = state.cine === 0 ? c.fromLog : CINE[state.cine - 1].sizeLog;
    const t = state.mode === "cineTransition" ? 1 : cineProgress();
    return formatLength(Math.pow(10, lerp(from, c.sizeLog, t)));
  }
  return formatLength(LEVELS[state.level].realSize(hole.r));
}

function updateHud(dt) {
  hudTimer += dt;
  if (hudTimer < 0.1) return;
  hudTimer = 0;

  // 시뮬레이션에서는 블랙홀 크기와 경과 시간만 보여준다 (단계 표시·삼킨 것 목록은 없음)
  hudSize.textContent = currentSizeText();
  hudTime.textContent = formatTime(state.elapsed);
}


// ===== 11. 진행 흐름 =====
// 처음 화면에서 고른 방식으로 시작한다
function begin(mode, nickname) {
  settings.name = nickname || document.getElementById("nameInput").value.trim() || "이름 없는 블랙홀";
  settings.mode = mode;

  initAudio();
  if (audio) audio.ac.resume();
  setPitch(0);
  setVolume(0.2);

  const setupEl = document.getElementById("setup");
  setupEl.classList.add("fade-out");
  setTimeout(() => setupEl.classList.add("hidden"), 800);

  hudName.textContent = (mode === "game" ? "🧑‍🚀 " : "🕳️ ") + settings.name;
  hudPlace.textContent = MODE_LABELS[mode];
  hudEl.classList.remove("hidden");

  state.timer = 0;
  state.elapsed = 0;
  eatenTotals = [];
  eatenDirty = true;
  fx.rings = [];
  fx.debris = [];
  cineObjects = [];
  bangParticles = [];

  // 미니게임은 js/escapegame.js가 맡는다
  if (mode === "game") {
    document.body.classList.add("game-mode");
    state.mode = "game";
    escapeGame.start();
    return;
  }

  // 성장기는 도시부터, 실험실은 도시와 지구를 건너뛰고 태양계부터
  state.level = mode === "observe" ? LEVELS.length - 1 : 0;
  LEVELS[state.level].sim().start();
  startPlay();
}

function startPlay() {
  const level = LEVELS[state.level];
  state.mode = "play";
  state.timer = 0;
  if (eatenTotals[state.level] === undefined) eatenTotals[state.level] = 0;
  eatenDirty = true;
  showTitle(`LEVEL ${state.level + 1}`, level.title);
  // 그 사이에 단계가 바뀌었으면(다시 하기 등) 예전 해설은 띄우지 않는다
  setTimeout(() => { if (state.mode === "play" && LEVELS[state.level] === level) narrate(level.intro, 3500); }, 800);
  setPitch(state.level);
  hintEl.textContent = level.hint || "🖱️ 마우스(손가락)로 블랙홀을 움직여 보세요";
}

function startLevelUp() {
  const from = LEVELS[state.level];
  state.mode = "levelup";
  state.timer = 0;
  state.trans = {
    from: state.level,
    to: state.level + 1,
    holeFrom: holeScreen(),
    rFrom: hole.r
  };
  shake(12);
  addRing(holeScreen(), 1.5);
  thump(1.5);
  narrate(from.done);
  showTitle("LEVEL UP!", state.level + 1 < LEVELS.length ? LEVELS[state.level + 1].title : "블랙홀의 폭주");

  if (state.level === LEVELS.length - 1) return;   // 태양계 다음은 영상 단계

  // 다음 단계를 미리 준비해 둔다 (서서히 나타남)
  if (state.level === 0) earthSim.prepare();
}

function updateLevelUp(dt) {
  const tr = state.trans;
  const t = state.timer;
  const k = easeInOut(clamp(t / 3, 0, 1));

  if (tr.from === 0) {
    // 도시 → 지구: 도시가 멀어지며 둥근 지구가 나타나고, 블랙홀은 화면 가운데로
    hole.x = lerp(tr.holeFrom.x - centerX, 0, k);
    hole.y = lerp(tr.holeFrom.y - centerY, 0, k);
    hole.r = lerp(tr.holeFrom.r, 5 * unit / 800, k);
    if (t > 3.6) {
      citySim.stop();
      state.level = 1;
      earthSim.start();
      startPlay();
    }

  } else if (tr.from === 1) {
    // 지구 → 태양계: 지구를 삼킨 블랙홀이 우주로 (지구 단계에서 이미 무너지는 장면을 보여줬다)
    hole.x = lerp(hole.x, 0, Math.min(1, dt * 2));
    hole.y = lerp(hole.y, 0, Math.min(1, dt * 2));
    if (t > 2.2) {
      state.level = 2;
      solarSim.start();
      startPlay();
    }

  } else if (tr.from === 2) {
    // 태양계 → 영상 단계: 블랙홀이 화면 가운데로 오며 커진다
    const h0 = tr.holeFrom;
    hole.sr = lerp(h0.r, CINE_START_R * unit, k);
    hole.r = hole.sr;
    hole.x = lerp(h0.x - centerX, 0, k);
    hole.y = lerp(h0.y - centerY, 0, k);
    if (t > 3.2) {
      hole.sr = CINE_START_R * unit;
      hintEl.textContent = "이제 블랙홀이 스스로 모든 것을 삼킵니다";
      startCine(0);
    }
  }
}

function startCine(index) {
  const c = CINE[index];
  state.mode = "cine";
  state.cine = index;
  state.eaten = 0;
  state.timer = 0;
  hole.startR = hole.sr;
  cineObjects = c.create();
  state.total = cineObjects.length;
  eatenTotals[LEVELS.length + index] = 0;
  eatenDirty = true;
  showTitle(`STAGE ${LEVELS.length + index + 1} / ${TOTAL_STAGES}`, c.title);
  setTimeout(() => narrate(c.intro), 900);
  setPitch(LEVELS.length + index);
}

function completeCine() {
  state.mode = "cineTransition";
  state.timer = 0;
  state.fromR = hole.sr;
  shake(12);
  addRing({ x: centerX, y: centerY, r: hole.sr }, 1.5);
  thump(1.5);
  narrate(CINE[state.cine].done);
}

const voidScript = [
  [0.5, "모든 것을 삼켰습니다."],
  [4, "이제 삼킬 것이 아무것도 남지 않았습니다."],
  [7.5, "그리고..."]
];

function startVoid() {
  state.mode = "void";
  state.timer = 0;
  state.script = 0;
  state.fromR = hole.sr;
  setVolume(0);
}

function startBigBang() {
  state.mode = "bigbang";
  state.timer = 0;
  bangFlash = 1;
  bangParticles = [];
  bgStars = [];
  shake(20);
  fx.rings.push({ x: centerX, y: centerY, r: 5, speed: unit * 0.9, life: 1, width: 6 });
  const sp = unit / 800;
  for (let i = 0; i < 1800; i++) {
    const a = rand(0, 6.28);
    const v = Math.pow(Math.random(), 0.5) * 650 * sp;
    bangParticles.push({
      x: centerX, y: centerY, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      size: rand(0.8, 2.4), color: `hsla(${pick([30, 45, 200, 220, 280, 0])}, 100%, ${rand(70, 95)}%, ${rand(0.5, 1)})`
    });
  }
  boom();
  hudEl.classList.add("hidden");
  setTimeout(showEnding, 3500);
}


// ===== 12. 엔딩 =====
const MODE_LABELS = { play: "🌱 블랙홀 성장기", observe: "🔬 블랙홀 실험실", game: "🧑‍🚀 블랙홀 피하기" };

function showEnding() {
  state.mode = "ending";
  const result = document.getElementById("endingResult");
  result.innerHTML = "블랙홀 <b></b>이(가)<br>모든 것을 삼켰습니다.";
  result.querySelector("b").textContent = `'${settings.name}'`;   // 닉네임은 글자 그대로 넣는다 (HTML로 해석되지 않게)
  document.getElementById("ending").classList.remove("hidden");
}

function restart() {
  citySim.stop();
  earthSim.stop();
  solarSim.stop();
  escapeGame.stop();
  document.body.classList.remove("game-mode");
  document.getElementById("ending").classList.add("hidden");
  const setupEl = document.getElementById("setup");
  setupEl.classList.remove("hidden", "fade-out");
  state.mode = "setup";
  state.level = 0;
  state.paused = false;
  cineObjects = [];
  bangParticles = [];
  eatenTotals = [];
  fx.rings = [];
  fx.debris = [];
  fx.jet = 0;
  resetBgStars();
}


// ===== 13. 매 프레임 업데이트 =====
function update(dt) {
  const simDt = dt * state.speed;
  state.timer += dt;
  hole.flash = Math.max(0, hole.flash - dt * 1.5);
  updateDisk(simDt);
  updateFx(dt);

  // 배경 별 (영상 단계에서는 블랙홀 쪽으로 끌려 들어감)
  const pullStars = state.mode === "cine" || state.mode === "void";
  for (let i = 0; i < bgStars.length; i++) {
    const s = bgStars[i];
    s.tw += dt * 3;
    if (state.mode === "cineTransition") s.dist *= 1 - dt * 0.5;
    if (pullStars) {
      const reach = Math.max(hole.sr, unit * 0.05);
      s.vel += unit * 0.4 * reach * reach / (s.dist * s.dist) * 0.15 * simDt * (state.mode === "void" ? 6 : 1);
      s.dist -= s.vel * simDt;
    }
    if (s.dist < Math.max(hole.sr, 2)) {
      if (state.mode === "void") { bgStars.splice(i, 1); i--; }
      else bgStars[i] = createBgStar(true);
    }
  }

  if (state.mode === "setup") {
    hole.sr += (unit * 0.06 - hole.sr) * Math.min(1, dt * 2);

  } else if (state.mode === "play") {
    // 도시·지구·태양계: 각 단계의 시뮬레이터가 맡는다
    state.elapsed += dt;
    LEVELS[state.level].sim().update(dt, simDt);

  } else if (state.mode === "levelup") {
    state.elapsed += dt;
    updateLevelUp(dt);

  } else if (state.mode === "game" || state.mode === "gameover") {
    if (state.mode === "game") state.elapsed += dt;
    escapeGame.update(dt);
    return;   // 미니게임은 계기판을 스스로 바꾼다

  } else if (state.mode === "cine") {
    state.elapsed += dt;
    updateCine(simDt);
    const target = lerp(hole.startR, CINE_END_R * unit, Math.sqrt(cineProgress()));
    hole.sr += (target - hole.sr) * Math.min(1, dt * 2);
    if (cineObjects.length === 0) completeCine();

  } else if (state.mode === "cineTransition") {
    state.elapsed += dt;
    hole.sr = lerp(state.fromR, CINE_START_R * unit, easeInOut(clamp(state.timer / 2.2, 0, 1)));
    if (state.timer > 3.2) {
      if (state.cine === CINE.length - 1) startVoid();
      else startCine(state.cine + 1);
    }

  } else if (state.mode === "void") {
    hole.sr = lerp(state.fromR, 0, easeInOut(clamp(state.timer / 6, 0, 1)));
    if (state.script < voidScript.length && state.timer >= voidScript[state.script][0]) {
      narrate(voidScript[state.script][1], 2000);
      state.script++;
    }
    if (state.timer > 10.5) startBigBang();

  } else if (state.mode === "bigbang" || state.mode === "ending") {
    updateBang(dt);
  }

  if (state.mode !== "setup") updateHud(dt);
}


// ===== 14. 매 프레임 그리기 =====
function draw() {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  if (fx.shake > 0) ctx.translate(rand(-fx.shake, fx.shake), rand(-fx.shake, fx.shake));

  const mode = state.mode;
  if (mode === "setup") {
    drawSpace(1);
    drawHole({ x: centerX, y: centerY, r: hole.sr });

  } else if (mode === "play" || mode === "levelup") {
    drawLevelScene();

  } else if (mode === "game" || mode === "gameover") {
    escapeGame.draw();

  } else if (mode === "cine" || mode === "cineTransition" || mode === "void") {
    drawSpace(1);
    drawCine();
    drawHole({ x: centerX, y: centerY, r: hole.sr });
    if (mode === "void" && hole.sr < 3) {
      const pulse = 2 + Math.sin(state.timer * 8);
      const g = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, 30);
      g.addColorStop(0, "rgba(255, 255, 255, 0.9)");
      g.addColorStop(0.1, "rgba(255, 200, 150, 0.4)");
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(centerX, centerY, 15 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }

  } else {
    drawSpace(1);
    drawBang();
  }
  drawFx();
  ctx.restore();

  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

function drawLevelScene() {
  if (state.mode === "play") {
    LEVELS[state.level].sim().draw();
    return;
  }

  // 단계 사이 전환: 블랙홀이 화면 가운데로
  const tr = state.trans;
  const t = state.timer;
  drawSpace(1);
  if (tr.from === 0) {
    // 도시가 멀어지는 동안 둥근 지구가 커다랗게 나타나 제자리 크기로 줄어든다
    const earthA = clamp((t - 1.2) / 2, 0, 1);
    if (earthA < 1) citySim.drawLeaving(easeInOut(clamp(t / 3, 0, 1)));
    if (earthA > 0) {
      // 멀어진 땅 위로 우주와 지구가 서서히 겹쳐진다
      ctx.fillStyle = `rgba(0, 0, 0, ${earthA})`;
      ctx.fillRect(0, 0, width, height);
      drawSpace(earthA);
      const R = unit * 0.33 * Math.exp(lerp(Math.log(30), 0, clamp((t - 1.2) / 2.4, 0, 1)));
      ctx.globalAlpha = earthA;
      earthSim.drawGlobe(centerX, centerY, R, 120);
      ctx.globalAlpha = 1;
    }
  }
  drawHole(holeScreen());
}

let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (!state.paused) update(dt);
  draw();
  requestAnimationFrame(loop);
}


// ===== 15. 이벤트 =====
document.getElementById("playBtn").addEventListener("click", () => begin("play"));
document.getElementById("observeBtn").addEventListener("click", () => begin("observe"));
// 미니게임: 먼저 이번 달 순위표를 보여주고 닉네임을 받은 뒤 시작한다
const NICK_KEY = "blackholeNick";
const lobbyEl = document.getElementById("gameLobby");
const nickInput = document.getElementById("nickInput");
const nickError = document.getElementById("nickError");

function openLobby() {
  // 시작 화면에 적은 닉네임이 있으면 그걸, 없으면 지난번에 쓴 닉네임을 미리 채운다
  let saved = "";
  try { saved = localStorage.getItem(NICK_KEY) || ""; } catch (err) { saved = ""; }
  saved = document.getElementById("nameInput").value.trim() || saved;
  nickInput.value = saved;
  nickError.textContent = "";
  document.getElementById("lobbyMonth").textContent = `🏆 ${escapeGame.monthLabel()} 순위`;
  escapeGame.renderRanking(document.getElementById("lobbyList"), saved, 10);
  document.getElementById("setup").classList.add("hidden");
  lobbyEl.classList.remove("hidden");
  nickInput.focus();
}

function closeLobby() {
  lobbyEl.classList.add("hidden");
  document.getElementById("setup").classList.remove("hidden", "fade-out");
}

function startFromLobby() {
  const nick = nickInput.value.trim().replace(/\s+/g, " ");
  if (nick.length < 2 || nick.length > 12) {
    nickError.textContent = "닉네임은 2~12자로 적어 주세요.";
    nickInput.focus();
    return;
  }
  try { localStorage.setItem(NICK_KEY, nick); } catch (err) { /* 저장이 막혀 있어도 게임은 진행 */ }
  lobbyEl.classList.add("hidden");
  begin("game", nick);
}

document.getElementById("gameBtn").addEventListener("click", openLobby);
document.getElementById("lobbyStart").addEventListener("click", startFromLobby);
document.getElementById("lobbyBack").addEventListener("click", closeLobby);
nickInput.addEventListener("keydown", function (e) {
  if (e.key === "Enter") startFromLobby();
});
document.getElementById("goRetry").addEventListener("click", function () {
  state.mode = "game";
  state.elapsed = 0;
  hudEl.classList.remove("hidden");
  setVolume(0.2);
  escapeGame.start();
});
document.getElementById("goMenu").addEventListener("click", restart);
document.getElementById("restartBtn").addEventListener("click", restart);

const speedBtn = document.getElementById("speedBtn");
speedBtn.addEventListener("click", function () {
  state.speed = state.speed === 1 ? 2 : state.speed === 2 ? 4 : 1;
  speedBtn.textContent = "×" + state.speed;
});

const soundBtn = document.getElementById("soundBtn");
soundBtn.addEventListener("click", function () {
  state.sound = !state.sound;
  soundBtn.textContent = state.sound ? "🔊" : "🔇";
  const playing = state.mode !== "void" && state.mode !== "bigbang" && state.mode !== "ending" && state.mode !== "gameover";
  setVolume(playing ? 0.2 : 0);
});

window.addEventListener("resize", resize);


// ===== 시작 =====
resize();
resetBgStars();
requestAnimationFrame(loop);
