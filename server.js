const fs=require("node:fs/promises");
const path = require("node:path");
const express = require("express");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "data");
const SCORES_FILE = path.join(DATA_DIR, "scores.json");

app.use(express.json({ limit: "10kb" }));
// public 폴더 안의 파일(html, css, js, 이미지)을 그대로 보여준다
app.use(express.static(path.join(__dirname, "public")));

async function readScores() {
  try {
    return JSON.parse(await fs.readFile(SCORES_FILE, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

async function writeScores(scores) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const temporaryFile = `${SCORES_FILE}.tmp`;
  await fs.writeFile(temporaryFile, JSON.stringify(scores, null, 2), "utf8");
  await fs.rename(temporaryFile, SCORES_FILE);
}
//이번달 구하는 함수
function monthKey(){
    const korea=new Date(Date.now()+9*60*60*1000);
    return korea.getUTCFullYear()+"-"+String(korea.getUTCMonth()+1).padStart(2,"0");
}

app.get("/api/scores", async (req, res, next) => {
  try {
    const month=/^\d{4}-\d{2}$/.test(req.query.month||"")? req.query.month:monthKey();
    const scores = await readScores();
    const list=scores
      .filter((s)=> s.month===month)
      .sort((a,b)=>b.score-a.score)
      .slice(0,10);
    return res.json({month, scores:list});
  } catch (error) {
    return next(error);
  }
});


app.post("/api/scores", async (req, res, next) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const score = Number(body.score);
    const place = typeof body.place === "string" ? body.place.slice(0, 30) : "";
    const clear = body.clear === true;

    // 검사: 틀리면 400으로 돌려보낸다
    if (name.length < 2 || name.length > 12) {
      return res.status(400).json({ message: "2~12자 사이로 닉네임을 입력해 주세요." });
    }
    if (!Number.isInteger(score) || score < 0 || score > 6000) {
      return res.status(400).json({ message: "점수가 올바르지 않습니다." });
    }

    const scores = await readScores();
    const month = monthKey();   // 달은 서버가 정한다 (조작 방지)

    // 이번 달에 같은 닉네임 기록이 있는지 (대소문자 무시)
    const old = scores.find(
      (s) => s.month === month && s.name.toLowerCase() === name.toLowerCase()
    );

    if (!old) {
      // 처음이면 새로 추가
      scores.push({ name, score, place, clear, month, date: new Date().toISOString() });
    } else if (score > old.score) {
      // 있으면 더 높은 점수일 때만 바꾼다
      old.score = score;
      old.place = place;
      old.clear = clear;
      old.date = new Date().toISOString();
    }

    await writeScores(scores);
    return res.status(201).json({ message: "기록이 저장되었습니다." });
  } catch (error) {
    return next(error);
  }
});



app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) {
    return next(error);
  }
  return res.status(500).json({ message: "서버 오류가 발생했습니다." });
});
app.listen(PORT, () => {
  console.log(`블랙홀 시뮬레이터 서버가 http://localhost:${PORT} 에서 실행 중입니다.`);
});