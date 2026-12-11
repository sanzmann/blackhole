// ============================================================
//  블랙홀 실험실의 실험 미션
//
//  solarsim.js가 사건(부서짐, 가라앉음, 튕겨 나감 등)이 생길 때 report()로 알려주면
//  어떤 미션을 해냈는지 판정하고, 왜 그런 일이 생겼는지 설명을 보여준다.
//  해낸 미션은 localStorage에 저장해서 다음에 들어와도 남아 있다.
//  '블랙홀 실험실'에서만 나오고, '블랙홀 성장기'의 태양계 단계에서는 나오지 않는다.
// ============================================================

const labMissions = (function () {
  const SAVE_KEY = "blackholeMissions";

  // on: 어떤 사건에서 확인할지, test: 성공 조건, hint: 해내는 방법, why: 성공하면 보여줄 과학 설명
  const MISSIONS = [
    {
      id: "sink", icon: "🫧", title: "태양 속에 가라앉히기",
      hint: "「지구만큼」을 고르고, 태양 바로 옆에서 태양 쪽으로 살짝 끌어 보세요.",
      why: "지구만 한 블랙홀은 지름이 2cm도 안 돼요. 태양보다 훨씬 가벼워서 태양을 찢지 못하고, 속으로 가라앉아 안쪽부터 아주 천천히 먹어 들어갑니다.",
      on: "sink", test: e => e.body.kind === "sun"
    },
    {
      id: "escape", icon: "💨", title: "태양계 탈출하기",
      hint: "「지구만큼」을 골라 바깥쪽으로 길게 끌어서 세게 던지세요. 살살 던지면 태양에 붙잡혀요.",
      why: "태양의 중력을 뿌리치려면 탈출 속도보다 빨라야 해요. 지구 궤도 근처에서는 초속 약 42km예요. 이보다 느리면 아무리 멀리 가도 결국 태양 쪽으로 되돌아옵니다.",
      on: "escape", test: e => e.massIndex === 0
    },
    {
      id: "saturn", icon: "💥", title: "토성 부수기",
      hint: "「따라가기」 목록에서 토성을 고르고, 「태양만큼」을 골라 바로 옆에서 토성 쪽으로 끌어 보세요.",
      why: "블랙홀에 가까운 쪽은 먼 쪽보다 훨씬 세게 당겨져요. 이 차이(조석력)가 토성을 뭉쳐 두는 중력보다 커지면 토성이 길게 늘어나다 부서집니다.",
      on: "destroy", test: e => e.body.name === "토성"
    },
    {
      id: "eject", icon: "🚀", title: "행성 튕겨 내기",
      hint: "「태양×10」을 골라 태양 근처를 스쳐 지나가게 세게 던지고, 시간을 빠르게 해서 기다려 보세요.",
      why: "무거운 블랙홀이 스쳐 지나가면 행성이 중력에 휘둘리며 속도를 얻어요. 탐사선이 쓰는 스윙바이와 같은 원리예요. 태양이 블랙홀에 끌려가면서 행성을 놓치기도 해요. 이렇게 태양을 떠난 행성은 떠돌이 행성이 됩니다.",
      on: "eject", test: () => true
    },
    {
      id: "sun", icon: "☀️", title: "태양 찢기",
      hint: "「태양만큼」이나 「태양×10」을 골라 태양 바로 옆에서 태양 쪽으로 살짝 끌어 보세요.",
      why: "별이 블랙홀에 너무 가까이 가면 조석력에 길게 찢어지고, 파편은 소용돌이치며 떨어져요. 실제 우주에서도 밝은 빛으로 관측되는 '조석 파괴 현상'입니다.",
      on: "destroy", test: e => e.body.kind === "sun"
    }
  ];

  const box = document.getElementById("labMissions");
  const toggleBtn = document.getElementById("labToggle");
  const listEl = document.getElementById("labList");
  const clearBtn = document.getElementById("labClear");

  let active = false;
  let done = load();
  let openId = null;      // 지금 설명을 펼쳐 둔 미션
  let folded = false;

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
      return new Set(Array.isArray(saved) ? saved.filter(id => MISSIONS.some(m => m.id === id)) : []);
    } catch (err) {
      return new Set();
    }
  }
  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify([...done]));
    } catch (err) {
      // 저장이 막힌 환경(시크릿 모드 등)에서는 이번에만 기억한다
    }
  }

  function nextMission() { return MISSIONS.find(m => !done.has(m.id)); }

  function render() {
    const count = `${done.size}/${MISSIONS.length}`;
    setFoldButton(toggleBtn, folded, "🧪", `미션 ${count}`, `실험 미션 ${count} ▴`);
    box.classList.toggle("folded", folded);
    clearBtn.classList.toggle("hidden", done.size === 0);

    listEl.innerHTML = "";
    for (const m of MISSIONS) {
      const ok = done.has(m.id), open = openId === m.id;
      const li = document.createElement("li");
      li.className = (ok ? "done" : "") + (open ? " open" : "");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = `${ok ? "✅" : m.icon} ${m.title}`;
      btn.setAttribute("aria-expanded", String(open));
      btn.addEventListener("click", function () {
        openId = open ? null : m.id;
        render();
      });
      li.appendChild(btn);
      if (open) {
        const p = document.createElement("p");
        p.textContent = ok ? m.why : "💡 " + m.hint;
        li.appendChild(p);
      }
      listEl.appendChild(li);
    }
  }

  // 실험실에 들어올 때와 「↺ 처음부터」를 누를 때
  function start() {
    const first = !active;
    active = settings.mode === "observe";
    box.classList.toggle("hidden", !active);
    if (!active) return;
    if (first) folded = window.matchMedia("(max-width: 600px), (max-height: 520px)").matches;
    const next = nextMission();
    openId = next ? next.id : null;
    render();
  }

  function stop() {
    active = false;
    box.classList.add("hidden");
  }

  // 사건이 생기면 solarsim.js가 부른다
  function report(event, detail) {
    if (!active) return;
    for (const m of MISSIONS) {
      if (done.has(m.id) || m.on !== event || !m.test(detail)) continue;
      done.add(m.id);
      save();
      openId = m.id;       // 방금 해낸 미션의 설명을 펼친다
      folded = false;
      render();
      pop();
      const all = done.size === MISSIONS.length;
      showTitle(all ? "ALL CLEAR!" : "MISSION CLEAR!", m.title);
      if (all) narrate("모든 실험을 마쳤어요. 이제 블랙홀 박사님이에요!", 3500);
    }
  }

  toggleBtn.addEventListener("click", function () {
    folded = !folded;
    render();
  });
  clearBtn.addEventListener("click", function () {
    done = new Set();
    save();
    openId = MISSIONS[0].id;
    render();
  });

  return { start, stop, report };
})();
