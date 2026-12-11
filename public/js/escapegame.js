// ============================================================
//  미니게임: 블랙홀 피하기
//
//  우주인을 움직여 운석·우주 쓰레기·인공위성·우주 정거장·우주선·행성을 피하며
//  지구에서 출발해 관측 가능한 우주의 끝까지, 그리고 그 너머로 끝없이 나아간다 (점수 = 간 거리).
//  앞으로 갈수록 블랙홀이 하나둘 늘어나고, 블랙홀마다 중력의 세기가 다르다.
//  우주의 끝을 넘으면 한 구간마다 블랙홀이 더 많아지고, 더 커지고, 더 빨라진다.
//  블랙홀의 크기(사건의 지평선 반지름)는 질량에 비례하므로, 중력도 크기에 비례하게 했다.
//    가속도 a = GRAV × (블랙홀 반지름) / (거리)²
//
//  기록은 서버(server.js의 /api/scores)로 보내고, 순위표도 서버에서 받아 온다.
//  simulation.js의 전역 변수와 함수(ctx, width, height, unit, state, drawHole ...)를 함께 쓴다.
// ============================================================

const escapeGame = (function () {
  const SCORE_KEY = "blackholeEscapeScores";
  const SEG = 3000;          // 구간 하나의 길이 (게임 거리)
  const THRUST = 950;        // 우주인 제트팩의 최대 가속도
  const VMAX = 430;          // 우주인 최고 속도
  const GRAV = 260000;       // 중력 상수: a = GRAV × 블랙홀 반지름 / 거리²
  const MAX_HP = 3;

  // 지나가는 곳 (지구에서의 실제 거리 m). 구간 사이는 로그로 이어서 거리를 보여준다
  const PLACES = [
    { name: "지구 궤도", m: 4e5, fact: "지구를 떠납니다. 블랙홀을 피해 최대한 멀리 가 보세요!" },
    { name: "달", m: 3.84e8, fact: "달을 지납니다. 빛으로 1.3초 걸리는 거리예요." },
    { name: "화성 궤도", m: 7.8e10, fact: "화성 궤도. 빛으로 약 4분 거리예요." },
    { name: "소행성대", m: 3.3e11, fact: "소행성대! 운석이 많아집니다." },
    { name: "목성 궤도", m: 6.3e11, fact: "목성은 지구 1,300개가 들어가는 거대한 행성이에요." },
    { name: "토성 궤도", m: 1.28e12, fact: "토성의 고리는 얼음과 돌 조각으로 되어 있어요." },
    { name: "해왕성 궤도", m: 4.3e12, fact: "해왕성. 태양 빛이 여기까지 오는 데 4시간이 걸려요." },
    { name: "카이퍼 벨트", m: 7e12, fact: "명왕성 같은 얼음 천체들이 모여 있는 곳이에요." },
    { name: "태양권 경계", m: 1.8e13, fact: "태양풍이 닿는 끝. 보이저 1호가 2012년에 지나간 곳이에요." },
    { name: "오르트 구름", m: 1.5e15, fact: "혜성들의 고향, 태양계의 가장 바깥 껍질이에요." },
    { name: "프록시마 센타우리", m: 4e16, fact: "태양 다음으로 가까운 별. 빛으로 4.2년 거리예요." },
    { name: "우리 은하 바깥", m: 9.5e20, fact: "우리 은하를 벗어났습니다. 별 수천억 개가 뒤에 있어요." },
    { name: "안드로메다 은하", m: 2.4e22, fact: "250만 광년 떨어진 이웃 은하예요." },
    { name: "관측 가능한 우주의 끝", m: 4.4e26, fact: "관측 가능한 우주의 끝을 넘었습니다! 여기서부터는 끝이 없어요. 갈수록 더 어려워집니다." }
  ];
  const LAST = PLACES.length - 1;   // 관측 가능한 우주의 끝. 여기부터는 끝없이 어려워진다

  // 우주의 끝을 넘어 몇 구간 더 갔는지 (그 전에는 0)
  function beyond(seg) { return Math.max(0, seg - LAST); }

  // 구간마다 동시에 있을 수 있는 블랙홀 개수 (우주의 끝을 넘으면 두 구간마다 하나씩, 최대 10개)
  const HOLE_COUNT = [1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 5, 5, 6, 6];
  function holeCount(seg) {
    return seg < HOLE_COUNT.length ? HOLE_COUNT[seg] : Math.min(10, 6 + Math.floor(beyond(seg) / 2));
  }

  // 구간 이름: 우주의 끝 너머는 "우주 너머 1단계, 2단계 …"
  function placeOf(seg) { return seg <= LAST ? PLACES[seg].name : `우주 너머 ${beyond(seg)}단계`; }

  // 구간마다 나오는 장애물 비율
  function obstacleTable(seg) {
    if (seg < 2) return { debris: 5, satellite: 3, station: 1, ship: 2, meteor: 1 };
    if (seg < 4) return { meteor: 7, debris: 2, ship: 1 };
    if (seg < 8) return { meteor: 4, giant: 1, ship: 1, debris: 1 };
    if (seg < LAST) return { meteor: 4, giant: 1, ship: 2 };
    return { meteor: 4, giant: 1, ship: 3, debris: 2 };
  }

  let active = false;
  let S = 1;                 // 화면 크기 배율 (unit / 800)
  let phase = "play";        // play, fall(블랙홀에 빨려 듦), boom(부서짐), clear, over
  let phaseT = 0;
  let t = 0;                 // 진행 시간
  let dist = 0;              // 나아간 거리 (게임 거리)
  let seg = 0;               // 지금 구간
  let scroll = 0;            // 지금 화면이 흐르는 속도 (px/s)
  let hp = MAX_HP;
  let invuln = 0;
  let cause = "";
  let spawnTimer = 0;
  let holeGap = 0;           // 다음 블랙홀이 나오기까지 남은 거리
  let hudTimer = 0, pitchTimer = 0;
  let lastRank = -1;

  const player = { x: 0, y: 0, vx: 0, vy: 0, gx: 0, gy: 0, thrust: false, ax: 0, ay: 0, fallFrom: null };
  const pointer = { x: 0, y: 0, on: false };
  const keys = {};
  let input = "pointer";

  let holes = [];
  let things = [];
  let particles = [];
  let stars = [];
  let landmarks = [];


  // ===== 장애물 그림 (처음 한 번만 그려 두고 매 프레임 붙인다) =====
  function makeSprite(size, paint) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d");
    g.translate(size / 2, size / 2);
    paint(g, size / 2);
    return c;
  }

  function paintMeteor(g, R) {
    const n = 11;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, r = R * rand(0.72, 0.95);
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    const grad = g.createRadialGradient(-R * 0.35, -R * 0.35, R * 0.1, 0, 0, R);
    grad.addColorStop(0, "#b5a796");
    grad.addColorStop(0.55, "#6b5e52");
    grad.addColorStop(1, "#2a231d");
    g.fillStyle = grad;
    g.fill();
    g.save();
    g.clip();
    for (let i = 0; i < 5; i++) {
      const a = rand(0, 6.28), r = rand(0, R * 0.55), cr = rand(R * 0.08, R * 0.2);
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      g.fillStyle = "rgba(0, 0, 0, 0.28)";
      g.beginPath();
      g.arc(x, y, cr, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "rgba(255, 240, 220, 0.18)";
      g.lineWidth = R * 0.03;
      g.beginPath();
      g.arc(x + cr * 0.15, y + cr * 0.15, cr, Math.PI * 0.1, Math.PI * 1.1);
      g.stroke();
    }
    g.restore();
  }

  // 거대 운석: 일반 운석보다 울퉁불퉁하고 어두우며, 갈라진 틈에서 붉은 빛이 새어 나온다 (부딪히면 위험하다는 표시)
  function paintGiant(g, R) {
    const n = 18, pts = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, r = R * rand(0.7, 0.96);
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    // 바깥쪽 붉은 열기
    const heat = g.createRadialGradient(0, 0, R * 0.6, 0, 0, R);
    heat.addColorStop(0, "rgba(255, 90, 40, 0.35)");
    heat.addColorStop(1, "rgba(255, 60, 20, 0)");
    g.fillStyle = heat;
    g.beginPath();
    g.arc(0, 0, R, 0, Math.PI * 2);
    g.fill();

    g.beginPath();
    pts.forEach(([x, y]) => g.lineTo(x * 0.93, y * 0.93));
    g.closePath();
    const grad = g.createRadialGradient(-R * 0.35, -R * 0.35, R * 0.1, 0, 0, R);
    grad.addColorStop(0, "#8a7464");
    grad.addColorStop(0.5, "#4a3a30");
    grad.addColorStop(1, "#1a1310");
    g.fillStyle = grad;
    g.fill();
    g.save();
    g.clip();
    // 크레이터
    for (let i = 0; i < 9; i++) {
      const a = rand(0, 6.28), r = rand(0, R * 0.65), cr = rand(R * 0.06, R * 0.17);
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      g.fillStyle = "rgba(0, 0, 0, 0.32)";
      g.beginPath();
      g.arc(x, y, cr, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "rgba(255, 230, 210, 0.15)";
      g.lineWidth = R * 0.02;
      g.beginPath();
      g.arc(x + cr * 0.15, y + cr * 0.15, cr, Math.PI * 0.1, Math.PI * 1.1);
      g.stroke();
    }
    // 갈라진 틈 (붉게 빛남)
    g.lineCap = "round";
    for (let i = 0; i < 4; i++) {
      let x = rand(-R * 0.5, R * 0.5), y = rand(-R * 0.5, R * 0.5);
      g.strokeStyle = "rgba(255, 120, 50, 0.85)";
      g.lineWidth = R * 0.025;
      g.shadowColor = "rgba(255, 80, 20, 0.9)";
      g.shadowBlur = R * 0.08;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += rand(-R * 0.18, R * 0.18);
        y += rand(-R * 0.18, R * 0.18);
        g.lineTo(x, y);
      }
      g.stroke();
    }
    g.restore();
  }

  function solarCells(g, x, y, w, h) {
    g.fillStyle = "#1f3f86";
    g.fillRect(x, y, w, h);
    g.strokeStyle = "rgba(150, 190, 255, 0.55)";
    g.lineWidth = Math.max(1, Math.min(w, h) * 0.04);
    for (let i = 1; i < 4; i++) {
      g.beginPath();
      g.moveTo(x + w * i / 4, y);
      g.lineTo(x + w * i / 4, y + h);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(x, y + h / 2);
    g.lineTo(x + w, y + h / 2);
    g.stroke();
    g.strokeStyle = "#c9ced6";
    g.strokeRect(x, y, w, h);
  }

  function paintDebris(g, R, kind) {
    g.rotate(rand(0, 6.28));
    if (kind === 0) {
      // 부서진 태양 전지판
      solarCells(g, -R * 0.85, -R * 0.35, R * 1.7, R * 0.7);
      g.globalCompositeOperation = "destination-out";
      g.beginPath();
      g.moveTo(R * 0.4, -R * 0.4);
      g.lineTo(R * 0.9, -R * 0.4);
      g.lineTo(R * 0.9, R * 0.2);
      g.fill();
      g.globalCompositeOperation = "source-over";
    } else if (kind === 1) {
      // 연료 탱크
      const grad = g.createLinearGradient(0, -R * 0.4, 0, R * 0.4);
      grad.addColorStop(0, "#f2f2f2");
      grad.addColorStop(1, "#7d8590");
      g.fillStyle = grad;
      g.beginPath();
      g.roundRect(-R * 0.85, -R * 0.38, R * 1.7, R * 0.76, R * 0.38);
      g.fill();
      g.fillStyle = "#e0782f";
      g.fillRect(-R * 0.2, -R * 0.38, R * 0.22, R * 0.76);
    } else {
      // 금속 조각
      g.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * Math.PI * 2, r = R * (i % 2 ? 0.45 : 0.9) * rand(0.8, 1);
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      const grad = g.createLinearGradient(-R, -R, R, R);
      grad.addColorStop(0, "#dfe3e8");
      grad.addColorStop(1, "#4a515b");
      g.fillStyle = grad;
      g.fill();
    }
  }

  function paintSatellite(g, R) {
    g.strokeStyle = "#aab2bd";
    g.lineWidth = R * 0.05;
    g.beginPath();
    g.moveTo(-R * 0.9, 0);
    g.lineTo(R * 0.9, 0);
    g.stroke();
    solarCells(g, -R * 0.98, -R * 0.24, R * 0.58, R * 0.48);
    solarCells(g, R * 0.4, -R * 0.24, R * 0.58, R * 0.48);
    const grad = g.createLinearGradient(-R * 0.25, -R * 0.25, R * 0.25, R * 0.25);
    grad.addColorStop(0, "#ffe08a");
    grad.addColorStop(1, "#a8761f");
    g.fillStyle = grad;
    g.fillRect(-R * 0.25, -R * 0.28, R * 0.5, R * 0.56);
    g.fillStyle = "#eef1f5";
    g.beginPath();
    g.ellipse(0, -R * 0.42, R * 0.2, R * 0.1, 0, 0, Math.PI * 2);
    g.fill();
  }

  function paintStation(g, R) {
    g.strokeStyle = "#9aa3ad";
    g.lineWidth = R * 0.05;
    g.beginPath();
    g.moveTo(-R * 0.95, 0);
    g.lineTo(R * 0.95, 0);
    g.stroke();
    for (const x of [-0.85, -0.62, 0.62, 0.85]) {
      solarCells(g, R * x - R * 0.08, -R * 0.5, R * 0.16, R * 0.42);
      solarCells(g, R * x - R * 0.08, R * 0.08, R * 0.16, R * 0.42);
    }
    const grad = g.createLinearGradient(0, -R * 0.1, 0, R * 0.1);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(1, "#8d96a3");
    g.fillStyle = grad;
    g.beginPath();
    g.roundRect(-R * 0.4, -R * 0.08, R * 0.8, R * 0.16, R * 0.08);
    g.fill();
    g.beginPath();
    g.roundRect(-R * 0.07, -R * 0.32, R * 0.14, R * 0.64, R * 0.07);
    g.fill();
    g.fillStyle = "#e9edf2";
    g.fillRect(-R * 0.3, R * 0.12, R * 0.18, R * 0.1);
    g.fillRect(R * 0.12, -R * 0.22, R * 0.18, R * 0.1);
  }

  function paintShip(g, R) {
    // 왼쪽(플레이어 쪽)을 보고 날아오는 로켓
    g.fillStyle = "#d8473b";
    g.beginPath();
    g.moveTo(R * 0.35, -R * 0.18);
    g.lineTo(R * 0.72, -R * 0.5);
    g.lineTo(R * 0.72, -R * 0.15);
    g.fill();
    g.beginPath();
    g.moveTo(R * 0.35, R * 0.18);
    g.lineTo(R * 0.72, R * 0.5);
    g.lineTo(R * 0.72, R * 0.15);
    g.fill();
    const grad = g.createLinearGradient(0, -R * 0.22, 0, R * 0.22);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(1, "#9aa2ad");
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(-R * 0.95, 0);
    g.quadraticCurveTo(-R * 0.55, -R * 0.24, -R * 0.3, -R * 0.22);
    g.lineTo(R * 0.7, -R * 0.2);
    g.lineTo(R * 0.7, R * 0.2);
    g.lineTo(-R * 0.3, R * 0.22);
    g.quadraticCurveTo(-R * 0.55, R * 0.24, -R * 0.95, 0);
    g.fill();
    g.fillStyle = "#d8473b";
    g.beginPath();
    g.moveTo(-R * 0.95, 0);
    g.quadraticCurveTo(-R * 0.7, -R * 0.2, -R * 0.55, -R * 0.21);
    g.lineTo(-R * 0.55, R * 0.21);
    g.quadraticCurveTo(-R * 0.7, R * 0.2, -R * 0.95, 0);
    g.fill();
    g.fillStyle = "#6fc3ff";
    g.strokeStyle = "#ffffff";
    g.lineWidth = R * 0.03;
    g.beginPath();
    g.arc(-R * 0.25, 0, R * 0.09, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = "#555c66";
    g.fillRect(R * 0.7, -R * 0.13, R * 0.12, R * 0.26);
  }

  const PLANET_PAL = [
    { name: "mars", c: ["#d9764a", "#b4532f", "#e39a6b"] },
    { name: "jupiter", c: ["#e8cfa6", "#c48a5a", "#f3e2c3", "#a8704a"] },
    { name: "saturn", c: ["#ecd9a8", "#cdb27a", "#f5e8c6"], ring: true },
    { name: "neptune", c: ["#4f7fe0", "#3a62c2", "#6d9cf0"] }
  ];

  function paintPlanet(g, R, pal) {
    const pr = pal.ring ? R * 0.55 : R * 0.95;
    const ring = (front) => {
      g.save();
      g.beginPath();
      if (front) g.rect(-R, 0, R * 2, R);
      else g.rect(-R, -R, R * 2, R);
      g.clip();
      g.strokeStyle = "rgba(230, 210, 160, 0.75)";
      g.lineWidth = R * 0.09;
      g.beginPath();
      g.ellipse(0, 0, R * 0.88, R * 0.24, -0.25, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = "rgba(200, 175, 120, 0.5)";
      g.lineWidth = R * 0.04;
      g.beginPath();
      g.ellipse(0, 0, R * 0.72, R * 0.19, -0.25, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    };
    if (pal.ring) ring(false);
    g.save();
    g.beginPath();
    g.arc(0, 0, pr, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = pal.c[0];
    g.fillRect(-pr, -pr, pr * 2, pr * 2);
    const bands = 9;
    for (let i = 0; i < bands; i++) {
      g.fillStyle = pal.c[i % pal.c.length];
      g.globalAlpha = 0.55;
      const y = -pr + (i + rand(-0.2, 0.2)) * pr * 2 / bands;
      g.beginPath();
      g.moveTo(-pr, y);
      for (let x = -pr; x <= pr; x += pr / 8) g.lineTo(x, y + Math.sin(x / pr * 5 + i) * pr * 0.03);
      g.lineTo(pr, y + pr * 0.14);
      g.lineTo(-pr, y + pr * 0.14);
      g.fill();
    }
    g.globalAlpha = 1;
    const shade = g.createRadialGradient(-pr * 0.4, -pr * 0.4, pr * 0.1, 0, 0, pr * 1.05);
    shade.addColorStop(0, "rgba(255, 255, 255, 0.18)");
    shade.addColorStop(0.6, "rgba(0, 0, 0, 0)");
    shade.addColorStop(1, "rgba(0, 0, 0, 0.75)");
    g.fillStyle = shade;
    g.fillRect(-pr, -pr, pr * 2, pr * 2);
    g.restore();
    if (pal.ring) ring(true);
  }

  let sprites = null;
  function buildSprites() {
    if (sprites) return;
    sprites = {
      meteor: [0, 1, 2, 3, 4, 5].map(() => makeSprite(128, paintMeteor)),
      debris: [0, 1, 2, 0, 1, 2].map(k => makeSprite(64, (g, R) => paintDebris(g, R, k))),
      satellite: [makeSprite(128, paintSatellite)],
      station: [makeSprite(256, paintStation)],
      ship: [makeSprite(128, paintShip)],
      giant: [0, 1, 2].map(() => makeSprite(256, paintGiant)),
      planet: {}
    };
    for (const pal of PLANET_PAL) sprites.planet[pal.name] = farPlanet(makeSprite(256, (g, R) => paintPlanet(g, R, pal)));
  }

  // 배경 행성: 멀리 있는 것처럼 흐리게, 색을 빼고, 푸르스름하게 어둡게 만들어 둔다
  function farPlanet(img) {
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d");
    g.filter = "blur(3px) saturate(0.5) brightness(0.65)";
    g.drawImage(img, 0, 0);
    g.filter = "none";
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = "rgba(20, 30, 70, 0.35)";
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }


  // ===== 시작 / 끝 =====
  function start() {
    buildSprites();
    S = unit / 800;
    active = true;
    phase = "play";
    phaseT = 0;
    t = 0;
    dist = 0;
    seg = 0;
    hp = MAX_HP;
    invuln = 0;
    spawnTimer = 2.5;      // 처음 몇 초는 장애물 없이
    holeGap = 900;
    holes = [];
    things = [];
    particles = [];
    landmarks = [];
    player.x = width * 0.22;
    player.y = height * 0.5;
    player.vx = player.vy = 0;
    player.fallFrom = null;
    pointer.on = false;
    input = "pointer";
    for (const k in keys) delete keys[k];
    stars = [];
    for (let i = 0; i < 160; i++) {
      stars.push({ x: rand(0, width), y: rand(0, height), z: pick([0.15, 0.3, 0.6]), size: rand(0.6, 1.8) });
    }
    document.getElementById("gameOver").classList.add("hidden");
    showTitle("MINI GAME", "블랙홀 피하기");
    setTimeout(() => { if (active && phase === "play") narrate(PLACES[0].fact, 3000); }, 900);
    hintEl.textContent = "🖱️ 마우스(손가락)로 우주인 움직이기 · ⌨️ 방향키/WASD도 돼요";
    updateGameHud(true);
  }

  function stop() {
    active = false;
    holes = [];
    things = [];
    particles = [];
    document.getElementById("gameOver").classList.add("hidden");
  }


  // ===== 중력 =====
  // 블랙홀의 중력: 크기(반지름)에 비례하고 거리의 제곱에 반비례
  function gravityAt(x, y) {
    let gx = 0, gy = 0;
    for (const h of holes) {
      const dx = h.x - x, dy = h.y - y;
      const d2 = dx * dx + dy * dy + (h.r * 0.5) * (h.r * 0.5);
      const a = GRAV * S * h.r / d2;
      const d = Math.sqrt(d2);
      gx += dx / d * a;
      gy += dy / d * a;
    }
    return [gx, gy];
  }

  // 제트팩을 최대로 써도 빠져나올 수 없는 거리
  function noReturn(r) { return Math.sqrt(GRAV * S * r / THRUST); }


  // ===== 만들기 =====
  function spawnHole() {
    const r = Math.min(50 + beyond(seg) * 3, 72, rand(13, 18 + seg * 2.4)) * S;   // 우주 너머에서는 더 큰 블랙홀도
    const nr = noReturn(r);
    let y = 0;
    for (let tries = 0; tries < 8; tries++) {
      y = rand(height * 0.12, height * 0.88);
      if (holes.every(h => Math.hypot(h.x - (width + nr * 2), h.y - y) > (noReturn(h.r) + nr) * 1.8)) break;
    }
    holes.push({ x: width + nr * 2.6, y, r, nr, vy: rand(-18, 18) * S, flash: 0 });
  }

  function spawnThing(type) {
    const base = { type, rot: rand(0, 6.28), spin: rand(-1, 1), alive: true };
    let o;
    if (type === "meteor") {
      const size = rand(12, 34) * S;
      o = { size, hit: size * 0.8, vx: -rand(30, 160) * S, vy: rand(-60, 60) * S, spin: rand(-1.5, 1.5) };
    } else if (type === "debris") {
      // 쓰레기는 여러 개가 무리 지어 날아온다
      const y0 = rand(height * 0.1, height * 0.9), vx = -rand(30, 120) * S, vy = rand(-50, 50) * S;
      const n = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const size = rand(8, 14) * S;
        things.push(Object.assign({}, base, {
          size, hit: size * 0.8, x: width + size + rand(0, 90) * S, y: y0 + rand(-60, 60) * S,
          vx: vx + rand(-20, 20) * S, vy: vy + rand(-20, 20) * S, spin: rand(-4, 4), rot: rand(0, 6.28),
          sprite: pick(sprites.debris)
        }));
      }
      return;
    } else if (type === "satellite") {
      const size = 28 * S;
      o = { size, hit: size * 0.55, vx: -rand(20, 90) * S, vy: rand(-30, 30) * S, spin: rand(-0.6, 0.6) };
    } else if (type === "station") {
      const size = 78 * S;
      o = { size, hit: size * 0.5, vx: -rand(10, 30) * S, vy: rand(-10, 10) * S, spin: rand(-0.12, 0.12), heavy: true };
    } else if (type === "ship") {
      const size = 28 * S;
      o = { size, hit: size * 0.55, vx: -rand(230, 330) * S, vy: 0, spin: 0, rot: 0 };
    } else if (type === "giant") {
      // 거대 운석: 크고 느리게 굴러오며, 블랙홀에도 거의 안 끌려간다
      const size = rand(55, 95) * S;
      o = { size, hit: size * 0.78, vx: -rand(10, 50) * S, vy: rand(-15, 15) * S, spin: rand(-0.35, 0.35), heavy: true };
      // 화면 위나 아래에 걸쳐서 나오게 해서 피할 길을 남긴다
      o.y = Math.random() < 0.5 ? rand(-size * 0.3, height * 0.32) : rand(height * 0.68, height + size * 0.3);
    }
    o = Object.assign({}, base, o);
    o.x = width + o.size + 10;
    if (o.y === undefined) o.y = rand(height * 0.06, height * 0.94);
    o.sprite = o.spriteImg || pick(sprites[type]);
    things.push(o);
  }

  function pickType() {
    const table = obstacleTable(seg);
    let sum = 0;
    for (const k in table) sum += table[k];
    let r = Math.random() * sum;
    for (const k in table) {
      r -= table[k];
      if (r <= 0) return k;
    }
    return "meteor";
  }

  // 지나가는 행성 (배경 장식, 부딪히지 않음)
  const LANDMARK = { 2: "mars", 4: "jupiter", 5: "saturn", 6: "neptune" };

  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, 6.28), v = rand(0.2, 1) * speed * S;
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, size: rand(1, 3) * S, color });
    }
  }


  // ===== 매 프레임 =====
  function update(dt) {
    if (!active) return;
    S = unit / 800;
    t += dt;
    phaseT += dt;

    // 화면이 흐르는 속도: 멀리 갈수록 빨라진다
    const target = (Math.min(430, 180 + seg * 18) + Math.min(220, beyond(seg) * 20)) * S;
    scroll += (target - scroll) * Math.min(1, dt * 1.5);
    if (phase === "over") scroll *= 1 - Math.min(1, dt * 0.8);
    if (phase === "play") dist += scroll / S * dt;

    // 다음 구간
    const newSeg = Math.floor(dist / SEG);
    if (newSeg > seg && phase === "play") {
      const before = holeCount(seg);
      seg = newSeg;
      let text;
      if (seg <= LAST) {
        showTitle(`${seg} / ${LAST}`, PLACES[seg].name);
        text = PLACES[seg].fact;
      } else {
        showTitle("우주 너머", `${beyond(seg)}단계`);
        text = "더 빨라지고, 블랙홀이 더 커집니다!";
      }
      if (holeCount(seg) > before) text += ` 블랙홀이 최대 ${holeCount(seg)}개까지 나타납니다!`;
      narrate(text, 3200);
      thump(seg === LAST ? 1.2 : 0.4);
      if (LANDMARK[seg]) {
        const R = rand(110, 170) * S;
        landmarks.push({ x: width + R, y: rand(height * 0.2, height * 0.8), R, img: sprites.planet[LANDMARK[seg]] });
      }
    }

    updateStars(dt);
    updateHoles(dt);
    updateThings(dt);
    updatePlayer(dt);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += (p.vx - scroll * 0.5) * dt;
      p.y += p.vy * dt;
      p.life -= dt * 1.2;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = landmarks.length - 1; i >= 0; i--) {
      landmarks[i].x -= scroll * 0.12 * dt;   // 멀리 있어서 아주 느리게 지나간다
      if (landmarks[i].x < -landmarks[i].R * 2) landmarks.splice(i, 1);
    }
    for (const h of holes) h.flash = Math.max(0, h.flash - dt * 2);

    if (phase === "fall" && phaseT > 1.6) finish("hole");
    if (phase === "boom" && phaseT > 1.4) finish("crash");

    // 가까운 블랙홀의 중력이 셀수록 배경음이 낮아진다
    pitchTimer += dt;
    if (pitchTimer > 0.25) {
      pitchTimer = 0;
      const g = Math.hypot(player.gx, player.gy) / (THRUST * S);
      setPitch(clamp(g * 4, 0, 6));
    }
    hudTimer += dt;
    if (hudTimer > 0.1) {
      hudTimer = 0;
      updateGameHud(false);
    }
  }

  function updateStars(dt) {
    for (const s of stars) {
      s.x -= scroll * s.z * dt;
      if (s.x < 0) {
        s.x += width;
        s.y = rand(0, height);
      }
    }
  }

  function updateHoles(dt) {
    // 앞으로 나아간 만큼 다음 블랙홀이 다가온다
    if (phase === "play") {
      holeGap -= scroll / S * dt;
      const onScreen = holes.filter(h => h.x > -h.nr).length;
      if (holeGap <= 0 && onScreen < holeCount(seg)) {
        spawnHole();
        holeGap = Math.max(150, rand(380, 700) - seg * 15);
      }
    }
    for (let i = holes.length - 1; i >= 0; i--) {
      const h = holes[i];
      h.x -= scroll * dt;
      h.y += h.vy * dt;
      if (h.y < height * 0.1 || h.y > height * 0.9) h.vy = -h.vy;
      if (h.x < -h.nr * 3) holes.splice(i, 1);
    }
  }

  function updateThings(dt) {
    if (phase === "play") {
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnThing(pickType());
        // 멀리 갈수록 장애물이 자주 나온다 (우주 너머에서는 구간마다 8%씩 더 자주, 최대 0.18초 간격)
        spawnTimer = Math.max(0.18, lerp(1.05, 0.38, clamp(seg / 12, 0, 1)) * Math.pow(0.92, beyond(seg))) * rand(0.7, 1.3);
      }
    }
    for (let i = things.length - 1; i >= 0; i--) {
      const o = things[i];
      // 가벼운 것들은 블랙홀에 끌려가다 빨려 들어간다
      if (!o.heavy) {
        const [gx, gy] = gravityAt(o.x, o.y);
        o.vx += gx * dt;
        o.vy += gy * dt;
        for (const h of holes) {
          if (Math.hypot(h.x - o.x, h.y - o.y) < h.r * 0.9) {
            o.alive = false;
            h.flash = 1;
            if (h.x > 0 && h.x < width) pop();
          }
        }
        if (o.type === "ship") o.rot = Math.atan2(-o.vy, -o.vx);
      }
      o.x += (o.vx - scroll) * dt;
      o.y += o.vy * dt;
      o.rot += o.spin * dt;
      if (!o.alive || o.x < -o.size * 2 || o.y < -o.size * 3 - height * 0.3 || o.y > height * 1.3 + o.size * 3) things.splice(i, 1);
    }
  }

  function updatePlayer(dt) {
    const p = player;
    const T = THRUST * S, V = VMAX * S;
    [p.gx, p.gy] = gravityAt(p.x, p.y);

    if (phase === "fall") {
      // 블랙홀로 빙글빙글 빨려 들어간다
      const f = p.fallFrom;
      const k = clamp(phaseT / 1.4, 0, 1);
      f.angle += dt * (2 + k * 10);
      f.h.x -= 0; // 블랙홀은 updateHoles에서 이미 움직였다
      p.x = f.h.x + Math.cos(f.angle) * f.r0 * (1 - k);
      p.y = f.h.y + Math.sin(f.angle) * f.r0 * (1 - k);
      return;
    }
    if (phase === "boom" || phase === "over") return;

    // 제트팩: 마우스를 따라가거나 방향키로 민다
    let ax = 0, ay = 0;
    if (input === "keys") {
      const dx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const dy = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
      if (dx || dy) {
        const n = Math.hypot(dx, dy);
        ax = dx / n * T;
        ay = dy / n * T;
      }
      p.vx *= 1 - Math.min(1, dt * 1.5);
      p.vy *= 1 - Math.min(1, dt * 1.5);
    } else if (pointer.on) {
      let dvx = (pointer.x - p.x) * 4, dvy = (pointer.y - p.y) * 4;
      const dv = Math.hypot(dvx, dvy);
      if (dv > V) { dvx = dvx / dv * V; dvy = dvy / dv * V; }
      ax = (dvx - p.vx) * 6;
      ay = (dvy - p.vy) * 6;
      const a = Math.hypot(ax, ay);
      if (a > T) { ax = ax / a * T; ay = ay / a * T; }
    }
    p.ax = ax;
    p.ay = ay;
    p.thrust = Math.hypot(ax, ay) > T * 0.15;

    p.vx += (ax + p.gx) * dt;
    p.vy += (ay + p.gy) * dt;
    const v = Math.hypot(p.vx, p.vy);
    if (v > V * 1.6) { p.vx = p.vx / v * V * 1.6; p.vy = p.vy / v * V * 1.6; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // 화면 밖으로는 못 나간다
    const minX = width * 0.05, maxX = width * 0.8;
    if (p.x < minX) { p.x = minX; p.vx = Math.max(0, p.vx); }
    if (p.x > maxX) { p.x = maxX; p.vx = Math.min(0, p.vx); }
    if (p.y < height * 0.04) { p.y = height * 0.04; p.vy = Math.max(0, p.vy); }
    if (p.y > height * 0.96) { p.y = height * 0.96; p.vy = Math.min(0, p.vy); }

    invuln = Math.max(0, invuln - dt);
    const pr = 13 * S;

    // 사건의 지평선에 닿으면 끝
    for (const h of holes) {
      const d = Math.hypot(h.x - p.x, h.y - p.y);
      if (d < h.r + pr * 0.3) {
        phase = "fall";
        phaseT = 0;
        p.fallFrom = { h, r0: d, angle: Math.atan2(p.y - h.y, p.x - h.x) };
        h.flash = 1;
        shake(10);
        thump(1.6);
        narrate("사건의 지평선을 넘었습니다... 빛조차 빠져나올 수 없어요.", 2500);
        return;
      }
    }

    // 장애물에 부딪힘
    if (invuln > 0) return;
    for (const o of things) {
      if (!o.alive) continue;
      const dx = p.x - o.x, dy = p.y - o.y;
      const d = Math.hypot(dx, dy);
      if (d < o.hit + pr) {
        hp--;
        invuln = 1.6;
        const nx = dx / (d || 1), ny = dy / (d || 1);
        p.vx = nx * 320 * S;
        p.vy = ny * 320 * S;
        burst(o.x, o.y, "rgba(255, 200, 140, 1)", 18, 160);
        if (!o.heavy) o.alive = false;
        shake(8);
        thump(0.6);
        if (hp <= 0) {
          phase = "boom";
          phaseT = 0;
          burst(p.x, p.y, "rgba(255, 255, 255, 1)", 50, 260);
          burst(p.x, p.y, "rgba(255, 150, 60, 1)", 40, 200);
          cause = o.type;
        }
        return;
      }
    }
  }

  // ===== 게임 끝: 기록 저장, 결과 화면 =====
  const CAUSE_TEXT = {
    hole: "블랙홀에 빨려 들어갔습니다",
    meteor: "운석에 부딪혔습니다",
    debris: "우주 쓰레기에 부딪혔습니다",
    satellite: "인공위성에 부딪혔습니다",
    station: "우주 정거장에 부딪혔습니다",
    ship: "우주선과 부딪혔습니다",
    giant: "거대 운석에 부딪혔습니다"
  };

  function score() { return Math.floor(dist / 10); }
  function realDistance() {
    const x = dist / SEG;
    // 우주의 끝 너머: 한 구간마다 거리가 약 3배씩 (10^0.5)
    if (x >= LAST) return PLACES[LAST].m * Math.pow(10, (x - LAST) * 0.5);
    const i = Math.floor(x);
    return Math.exp(lerp(Math.log(PLACES[i].m), Math.log(PLACES[i + 1].m), x - i));
  }
  function placeName() { return placeOf(Math.floor(dist / SEG)); }

  // 거리 글자: 우주 너머로 아주 멀어지면 '경', '해' 단위를 쓰고, 그보다 크면 10의 거듭제곱으로
  function distanceText() {
    const m = realDistance();
    const ly = m / 9.461e15;
    if (ly < 1e16) return formatLength(m);
    if (ly < 1e20) return (ly / 1e16).toFixed(1) + "경 광년";
    if (ly < 1e24) return (ly / 1e20).toFixed(1) + "해 광년";
    return "10^" + Math.floor(Math.log10(ly)) + " 광년";
  }

  // ===== 이번 달 순위표 =====
  // 기록마다 "2026-11" 같은 달을 붙여 두고, 이번 달 기록만 보여준다 (달이 바뀌면 새 순위표)
  // 닉네임 하나당 이번 달 최고 기록 하나만 남긴다
  function monthKey(d = new Date()) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  }
  function monthLabel(key = monthKey()) {
    const [y, m] = key.split("-");
    return `${y}년 ${Number(m)}월`;
  }
  function sameName(a, b) { return a.trim().toLowerCase() === b.trim().toLowerCase(); }

  // 서버에서 이번 달 순위표를 받아 온다 (GET /api/scores)
  async function loadScores() {
    try {
      const res = await fetch("/api/scores");
      const data = await res.json();
      return data.scores || [];   // 서버가 오류로 응답하면 scores가 없다
    } catch (err) {
      return [];   // 서버에 연결이 안 되면 빈 순위표
    }
  }

  // 기록을 서버로 보낸다 (POST /api/scores). 보낸 뒤 순위표를 다시 받아 와서 내 순위를 찾는다
  async function saveScore(rec) {
    try {
      await fetch("/api/scores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rec)
      });
    } catch (err) {
      // 서버에 연결이 안 되면 저장 없이 진행
    }
    const list = await loadScores();
    const best = list.find(r => sameName(r.name, rec.name));
    return { list, rank: best ? list.indexOf(best) : -1, improved: !!best && best.score === rec.score, best };
  }

  // 순위표를 <ol>에 채운다 (게임 결과 화면, 게임 시작 전 화면에서 같이 쓴다)
  async function renderRanking(ol, highlightName, count = 10) {
    const list = await loadScores();
    ol.innerHTML = "";
    if (list.length === 0) {
      ol.innerHTML = "<li><span>아직 이번 달 기록이 없어요. 첫 1위가 되어 보세요!</span></li>";
      return;
    }
    list.slice(0, count).forEach(function (r, i) {
      const li = document.createElement("li");
      if (highlightName && sameName(r.name, highlightName)) li.className = "latest";
      const medal = ["👑", "🥈", "🥉"][i] || `${i + 1}.`;
      li.innerHTML = `<span>${medal} ${escapeHtml(r.name)} · ${escapeHtml(r.place)}</span><span>${r.score.toLocaleString()}점</span>`;
      ol.appendChild(li);
    });
  }

  async function finish(why) {
    if (phase === "over") return;
    if (why !== "crash") cause = why;
    phase = "over";
    phaseT = 0;
    state.mode = "gameover";
    setVolume(0.05);
    stageTitleEl.classList.remove("show");   // 결과 화면 뒤에 구간 제목이 남지 않게

    const rec = {
      name: settings.name, score: score(), place: placeName(),
      seconds: Math.round(state.elapsed),
      date: new Date().toLocaleDateString("ko-KR"), month: monthKey()
    };
    const saved = await saveScore(rec);
    lastRank = saved.rank;

    let rankText;
    if (lastRank < 0) rankText = `이번 달 TOP 10에 도전해 보세요!`;
    else if (saved.improved && lastRank === 0) rankText = `👑 <b>이번 달 1위!</b>`;
    else if (saved.improved) rankText = `이번 달 <b>${lastRank + 1}위</b> (내 최고 기록 경신!)`;
    else rankText = `내 이번 달 최고 기록은 ${saved.best.score.toLocaleString()}점 (<b>${lastRank + 1}위</b>)`;

    document.getElementById("goSmall").textContent = CAUSE_TEXT[cause] || "";
    document.getElementById("goTitle").textContent = "GAME OVER";
    document.getElementById("goResult").innerHTML =
      `<b>${rec.place}</b> 너머, 지구에서 <b>${distanceText()}</b>까지 갔습니다<br>` +
      `점수 <b>${rec.score.toLocaleString()}</b>점 · ${formatTime(rec.seconds)}<br>` + rankText;

    document.getElementById("goMonth").textContent = `${monthLabel()} 순위`;
    await renderRanking(document.getElementById("goList"), rec.name, 5);
    setTimeout(() => { if (active && phase === "over") document.getElementById("gameOver").classList.remove("hidden"); }, 600);
    hudEl.classList.add("hidden");
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function updateGameHud(force) {
    const i = Math.floor(dist / SEG);
    if (i < LAST) {
      hudStage.textContent = `${i + 1}/${LAST} · ${PLACES[i + 1].name}(으)로`;
      progressBar.style.width = (clamp(dist / (LAST * SEG), 0, 1) * 100) + "%";
    } else {
      // 우주 너머: 막대는 다음 단계까지 얼마나 남았는지
      hudStage.textContent = `우주 너머 · ${beyond(i) + 1}단계로`;
      progressBar.style.width = ((dist / SEG - i) * 100) + "%";
    }
    document.getElementById("gameDist").textContent = distanceText();
    document.getElementById("gameScore").textContent = score().toLocaleString() + "점";
    document.getElementById("gameHearts").textContent = "❤️".repeat(Math.max(0, hp)) + "🖤".repeat(MAX_HP - Math.max(0, hp));
    hudTime.textContent = formatTime(state.elapsed);
    if (force) hudSize.textContent = "-";
  }


  // ===== 그리기 =====
  function draw() {
    if (!active) return;
    // 배경
    if (spaceBg) {
      ctx.globalAlpha = 0.55;
      ctx.drawImage(spaceBg, 0, 0, width, height);
      ctx.globalAlpha = 1;
    }
    for (const s of stars) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.25 + s.z})`;
      const len = Math.max(s.size, scroll * s.z * 0.03);
      ctx.fillRect(s.x, s.y, len, s.size);
    }
    // 멀리 지나가는 행성 (배경): 흐리고 어둡게, 격자보다 뒤에
    for (const l of landmarks) {
      ctx.globalAlpha = 0.55;
      ctx.drawImage(l.img, l.x - l.R, l.y - l.R, l.R * 2, l.R * 2);
      ctx.globalAlpha = 1;
    }
    drawGrid();

    // 떠나는 지구
    if (typeof earthSim !== "undefined" && dist < 2500) {
      const R = height * 0.7 / (1 + dist / 250);
      earthSim.drawGlobe(-R * 0.35 - dist * 0.05 * S, height * 0.55, R, t * 4);
    }

    for (const h of holes) drawField(h);
    for (const h of holes) {
      const keep = hole.flash;
      hole.flash = h.flash;
      drawHole(h);
      hole.flash = keep;
    }
    for (const o of things) drawThing(o);
    for (const h of holes) drawHoleLabel(h);

    for (const p of particles) {
      ctx.fillStyle = p.color.replace(/[\d.]+\)$/, p.life.toFixed(2) + ")");
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    drawPlayer();
    drawDanger();

  }

  // 시공간 격자: 블랙홀 쪽으로 휘어서 중력이 어디서 얼마나 센지 보인다
  function drawGrid() {
    const step = 46 * S;
    const off = (dist * S) % step;
    const cols = Math.ceil(width / step) + 2, rows = Math.ceil(height / step) + 2;
    const pts = [];
    for (let j = 0; j < rows; j++) {
      const row = [];
      for (let i = 0; i < cols; i++) {
        let x = i * step - off, y = j * step;
        let warp = 0;
        for (const h of holes) {
          const dx = h.x - x, dy = h.y - y;
          const d = Math.hypot(dx, dy) || 1;
          const m = Math.min(d * 0.85, 3.2 * h.r * h.r / d);
          x += dx / d * m;
          y += dy / d * m;
          warp = Math.max(warp, m / (h.r * 2));
        }
        row.push([x, y, warp]);
      }
      pts.push(row);
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(120, 160, 255, 0.13)";
    ctx.beginPath();
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const [x, y] = pts[j][i];
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
    }
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const [x, y] = pts[j][i];
        if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }

  // 블랙홀의 중력 범위: 흐린 보라빛(영향권)과 빨간 점선(탈출 불가 경계). 클수록 넓다
  function drawField(h) {
    const reach = h.nr * 2.6;
    const g = ctx.createRadialGradient(h.x, h.y, h.r, h.x, h.y, reach);
    g.addColorStop(0, "rgba(150, 90, 255, 0.3)");
    g.addColorStop(0.4, "rgba(120, 70, 220, 0.08)");
    g.addColorStop(1, "rgba(90, 60, 200, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(h.x, h.y, reach, 0, Math.PI * 2);
    ctx.fill();

    const pulse = 0.5 + Math.sin(t * 5) * 0.2;
    ctx.save();
    ctx.setLineDash([7 * S, 6 * S]);
    ctx.lineDashOffset = -t * 20;
    ctx.strokeStyle = `rgba(255, 80, 70, ${pulse})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(h.x, h.y, h.nr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawHoleLabel(h) {
    ctx.font = `500 ${Math.round(12 * Math.max(0.8, S))}px "Noto Sans KR", sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255, 190, 170, 0.85)";
    ctx.fillText(`중력 ×${(h.r / (13 * S)).toFixed(1)}`, h.x, h.y + h.nr + 16 * S);
  }

  function drawThing(o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot);
    if (o.type === "ship") {
      // 엔진 불꽃
      const fl = o.size * (0.5 + Math.random() * 0.25);
      const g = ctx.createLinearGradient(o.size * 0.8, 0, o.size * 0.8 + fl, 0);
      g.addColorStop(0, "rgba(255, 220, 140, 0.95)");
      g.addColorStop(1, "rgba(255, 90, 30, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(o.size * 0.8, -o.size * 0.12);
      ctx.lineTo(o.size * 0.8 + fl, 0);
      ctx.lineTo(o.size * 0.8, o.size * 0.12);
      ctx.fill();
    }
    ctx.drawImage(o.sprite, -o.size, -o.size, o.size * 2, o.size * 2);
    ctx.restore();
  }

  function drawPlayer() {
    const p = player;
    if (phase === "boom" || phase === "over") return;
    const size = 34 * S;
    ctx.save();
    ctx.translate(p.x, p.y);

    if (phase === "fall") {
      // 스파게티화: 블랙홀 쪽으로 길게 늘어나며 사라진다
      const k = clamp(phaseT / 1.4, 0, 1);
      const a = Math.atan2(p.fallFrom.h.y - p.y, p.fallFrom.h.x - p.x);
      ctx.rotate(a);
      ctx.scale(1 + k * 3, Math.max(0.05, 1 - k * 0.9));
      ctx.rotate(-a);
      ctx.globalAlpha = 1 - k;
    } else {
      // 중력이 당기는 방향과 세기 화살표
      const g = Math.hypot(p.gx, p.gy) / (THRUST * S);
      if (g > 0.05 && phase === "play") {
        const len = Math.min(1.5, g) * 46 * S;
        const ang = Math.atan2(p.gy, p.gx);
        ctx.strokeStyle = `hsla(${lerp(55, 0, clamp(g, 0, 1))}, 100%, 60%, 0.85)`;
        ctx.fillStyle = ctx.strokeStyle;
        ctx.lineWidth = 2;
        const ex = Math.cos(ang) * (size * 0.6 + len), ey = Math.sin(ang) * (size * 0.6 + len);
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * size * 0.6, Math.sin(ang) * size * 0.6);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ex + Math.cos(ang) * 7, ey + Math.sin(ang) * 7);
        ctx.lineTo(ex + Math.cos(ang + 2.4) * 7, ey + Math.sin(ang + 2.4) * 7);
        ctx.lineTo(ex + Math.cos(ang - 2.4) * 7, ey + Math.sin(ang - 2.4) * 7);
        ctx.fill();
      }
      // 제트팩 불꽃 (미는 방향의 반대쪽)
      if (p.thrust) {
        const ang = Math.atan2(-p.ay, -p.ax);
        const fl = size * (0.45 + Math.random() * 0.3);
        const bx = Math.cos(ang) * size * 0.3, by = Math.sin(ang) * size * 0.3;
        const g2 = ctx.createRadialGradient(bx, by, 0, bx, by, fl);
        g2.addColorStop(0, "rgba(255, 240, 200, 0.95)");
        g2.addColorStop(0.4, "rgba(255, 150, 60, 0.6)");
        g2.addColorStop(1, "rgba(255, 80, 20, 0)");
        ctx.fillStyle = g2;
        ctx.beginPath();
        ctx.arc(bx + Math.cos(ang) * fl * 0.4, by + Math.sin(ang) * fl * 0.4, fl * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      if (invuln > 0 && Math.floor(invuln * 10) % 2 === 0) ctx.globalAlpha = 0.35;
      ctx.rotate(clamp(p.vx * 0.0012 / S, -0.5, 0.5));
    }
    ctx.font = `${Math.round(size)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#000";
    ctx.fillText("🧑‍🚀", 0, 0);
    ctx.restore();
    ctx.textBaseline = "alphabetic";
  }

  // 중력이 제트팩보다 세지면 화면 가장자리가 붉어진다
  function drawDanger() {
    if (phase !== "play") return;
    const g = Math.hypot(player.gx, player.gy) / (THRUST * S);
    if (g < 0.55) return;
    const a = clamp((g - 0.55) * 0.9, 0, 0.55);
    const v = ctx.createRadialGradient(centerX, centerY, unit * 0.3, centerX, centerY, Math.hypot(width, height) / 2);
    v.addColorStop(0, "rgba(255, 0, 0, 0)");
    v.addColorStop(1, `rgba(255, 30, 20, ${a})`);
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, width, height);
  }


  // ===== 조작 =====
  function onPointer(e) {
    if (!active) return;
    pointer.x = e.clientX;
    // 손가락으로 할 때는 손가락에 가리지 않게 조금 위를 가리킨다
    pointer.y = e.clientY - (e.pointerType === "touch" ? 60 * S : 0);
    pointer.on = true;
    input = "pointer";
  }
  canvas.addEventListener("pointermove", onPointer);
  canvas.addEventListener("pointerdown", onPointer);

  const KEYMAP = {
    ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
    ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down"
  };
  window.addEventListener("keydown", function (e) {
    if (!active || !KEYMAP[e.code]) return;
    if (document.activeElement && document.activeElement.tagName === "INPUT") return;
    e.preventDefault();
    keys[KEYMAP[e.code]] = true;
    input = "keys";
  });
  window.addEventListener("keyup", function (e) {
    if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = false;
  });

  return { start, stop, update, draw, loadScores, renderRanking, monthLabel };
})();
