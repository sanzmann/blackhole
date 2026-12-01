const path = require("node:path");
const express = require("express");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 3000;

// Supabase(Postgres)에 연결. 주소는 비밀번호가 들어 있어서 환경 변수로만 받는다
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

app.use(express.json({ limit: "10kb" }));
// public 폴더 안의 파일(html, css, js, 이미지)을 그대로 보여준다
app.use(express.static(path.join(__dirname, "public")));

// 서버가 켜질 때 scores 표를 만들어 둔다 (이미 있으면 그대로 둔다)
async function setupDatabase() {
  await pool.query(`
    create table if not exists scores (
      month    text not null,
      name_key text not null,
      name     text not null,
      score    integer not null,
      place    text not null default '',
      clear    boolean not null default false,
      date     timestamptz not null default now(),
      primary key (month, name_key)
    )
  `);
}
//이번달 구하는 함수
function monthKey(){
    const korea=new Date(Date.now()+9*60*60*1000);
    return korea.getUTCFullYear()+"-"+String(korea.getUTCMonth()+1).padStart(2,"0");
}

app.get("/api/scores", async (req, res, next) => {
  try {
    const month=/^\d{4}-\d{2}$/.test(req.query.month||"")? req.query.month:monthKey();
    const result = await pool.query(
      "select name, score, place, clear from scores where month = $1 order by score desc limit 10",
      [month]
    );
    return res.json({ month, scores: result.rows });
  } catch (error) {
    return next(error);
  }
});


app.post("/api/scores", async (req, res, next) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const score = Number(body.score);
    const seconds = Number(body.seconds);   // 게임에서 걸린 시간 (게임이 이미 보내고 있음)
    const place = typeof body.place === "string" ? body.place.slice(0, 30) : "";
    const clear = body.clear === true;

    // 검사: 틀리면 400으로 돌려보낸다
    if (name.length < 2 || name.length > 12) {
      return res.status(400).json({ message: "2~12자 사이로 닉네임을 입력해 주세요." });
    }
        // 1초에 최대 약 65점까지만 오를 수 있으니, 걸린 시간에 비해 너무 높으면 조작으로 본다
    if (!Number.isInteger(score) || score < 0 || !Number.isFinite(seconds) || score > seconds * 70 + 100) {
      return res.status(400).json({ message: "점수가 올바르지 않습니다." });
    }

    const month = monthKey();   // 달은 서버가 정한다 (조작 방지)

    // 처음이면 새로 넣고, 같은 달·같은 닉네임이 있으면 더 높은 점수일 때만 바꾼다
    await pool.query(
      `insert into scores (month, name_key, name, score, place, clear)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (month, name_key) do update
         set name = excluded.name, score = excluded.score, place = excluded.place,
             clear = excluded.clear, date = now()
         where scores.score < excluded.score`,
      [month, name.toLowerCase(), name, score, place, clear]
    );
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
setupDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`블랙홀 시뮬레이터 서버가 http://localhost:${PORT} 에서 실행 중입니다.`);
    });
  })
  .catch((error) => {
    console.error("데이터베이스에 연결하지 못했습니다:", error.message);
    process.exit(1);
  });