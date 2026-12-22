/* 게임 일정 v2 — 공용 데이터·렌더러.
   데이터는 수집기 산출물 그대로 읽는다: events.json, games.json, status.json.
   시각은 전부 KST 로 보여준다. */
(() => {
  "use strict";

  const TZ = "Asia/Seoul";
  const DAY = 86400000;
  const SHOWN = new Set(["banner", "broadcast", "event", "launch"]);
  // 칩·제목에 쓰는 짧은 이름. 없는 게임은 원래 이름 그대로.
  const SHORT = {
    "명조: 워더링 웨이브": "명조", "붕괴: 스타레일": "스타레일", "젠레스 존 제로": "젠레스",
    "명일방주: 엔드필드": "엔드필드", "리버스: 1999": "리버스", "퍼니싱: 그레이 레이븐": "퍼니싱",
    "아주르 프로밀리아": "아주르", "승리의 여신: 니케": "니케",
    "블루 아카이브": "블아", "블루 아카이브 (일본)": "블아 일본",
  };
  const MISC = "기타";
  // 게임 색. 게임 이름 글자와, 카드에 올렸을 때 그림 주변 빛에만 쓴다 (넓은 면엔 안 쓴다).
  // 각 게임 대표 그림의 주된 색에서 골랐다. 없는 게임은 기본 글자색.
  const GAME_COLOR = {
    "명조: 워더링 웨이브": "#5ed6c8", "붕괴: 스타레일": "#8fa2ff", "원신": "#f0c46a",
    "젠레스 존 제로": "#c4ee3a", "이환": "#ff7aa6", "명일방주: 엔드필드": "#f2d43a",
    "리버스: 1999": "#e7a165", "퍼니싱: 그레이 레이븐": "#ff6262", "아주르 프로밀리아": "#bd9bff",
    "실버 팰리스": "#c9d3e3", "승리의 여신: 니케": "#f5b5a8",
    "블루 아카이브": "#62bfff", "블루 아카이브 (일본)": "#b4e1ff",
    "스텔라 소라": "#a9a4ff",
  };
  const gcolor = g => GAME_COLOR[g] || "";
  const gvar = g => (gcolor(g) ? `--g:${gcolor(g)};` : "");

  const D = { events: [], games: {}, status: null, order: [], now: new Date() };

  // ---------- 데이터 ----------
  async function getJSON(path) {
    try {
      const r = await fetch(path, { cache: "no-store" });
      return r.ok ? await r.json() : null;
    } catch (e) { return null; }
  }

  async function load() {
    const [ev, games, status] = await Promise.all([
      getJSON("events.json"), getJSON("games.json"), getJSON("status.json")]);
    D.games = games || {};
    D.status = status;
    D.now = new Date();
    D.events = Object.values(ev || {})
      .filter(e => e && SHOWN.has(e.type) && e.start)
      .map(e => {
        const s = new Date(e.start);
        let end = e.end ? new Date(e.end) : null;
        // 방송은 종료가 없다. 두 시간짜리로 본다.
        if (!end && e.type === "broadcast") end = new Date(s.getTime() + 2 * 3600e3);
        return Object.assign({}, e, { s, e: end });
      });
    // 게임 순서: 수집 게임(games.json 순서) → 그 밖의 게임(이터널 리턴 등) → '기타'.
    // 출시 예정에만 있는 게임은 아직 일정이 없으니 게임 목록에 넣지 않는다.
    const known = Object.keys(D.games);
    const extra = [...new Set(D.events.filter(e => e.type !== "launch").map(e => e.game))]
      .filter(g => !known.includes(g) && g !== MISC).sort();
    D.base = known.concat(extra).concat(D.events.some(e => e.game === MISC) ? [MISC] : []);
    sortGames();
    document.dispatchEvent(new CustomEvent("data"));
    return D;
  }

  // ---------- 내 게임 ----------
  // 별표한 게임은 모든 목록에서 앞에 온다. 브라우저에만 저장한다.
  const store = {
    get(k, d) { try { const v = localStorage.getItem("gsched-v2:" + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("gsched-v2:" + k, JSON.stringify(v)); } catch (e) {} },
  };
  const saved = store.get("pins", []);
  const pins = new Set(Array.isArray(saved) ? saved : []);
  const pinned = e => gamesOf(e).some(g => pins.has(g));
  const mineFirst = (a, b) => pinned(b) - pinned(a);
  function sortGames() { D.order = D.base.slice().sort((a, b) => pins.has(b) - pins.has(a)); }
  function pinButton(g, label = "") {
    const on = pins.has(g);
    return `<button type="button" class="pin" data-pin="${esc(g)}" aria-pressed="${on}" aria-label="${esc(short(g))} 내 게임" title="내 게임"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1L3.2 9.6l6.1-.8z"/></svg>${label ? `<span>${label}</span>` : ""}</button>`;
  }
  document.addEventListener("click", ev => {
    const b = ev.target.closest && ev.target.closest("[data-pin]");
    if (!b) return;
    const g = b.dataset.pin;
    if (pins.has(g)) pins.delete(g); else pins.add(g);
    store.set("pins", [...pins]);
    sortGames();
    document.querySelectorAll("[data-pin]").forEach(x => x.setAttribute("aria-pressed", String(pins.has(x.dataset.pin))));
    document.dispatchEvent(new CustomEvent("pins", { detail: g }));
  });

  // ---------- 시각 ----------
  const fmtParts = new Intl.DateTimeFormat("ko-KR", {
    timeZone: TZ, year: "numeric", month: "numeric", day: "numeric",
    weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  function parts(d) {
    const o = {};
    for (const p of fmtParts.formatToParts(d)) o[p.type] = p.value;
    return o;
  }
  function dayKey(d) { const p = parts(d); return `${p.year}-${p.month.padStart(2, "0")}-${p.day.padStart(2, "0")}`; }
  function dayIndex(d) { return Math.floor(Date.parse(dayKey(d) + "T00:00:00Z") / DAY); }
  function dateLabel(d, withTime = true) {
    const p = parts(d);
    const t = `${p.hour}:${p.minute}`;
    const time = withTime && t !== "00:00" ? ` ${t}` : "";
    return `${p.month}.${p.day} (${p.weekday})${time}`;
  }
  function shortDate(d) { const p = parts(d); return `${p.month}.${p.day}`; }

  function isLive(e, now = D.now) { return e.s <= now && (!e.e || e.e > now); }
  function isUpcoming(e, now = D.now) { return e.s > now; }

  // 남은 시간 문구. 사람이 '언제까지/언제부터' 만 보면 되도록 한 줄로.
  function timing(e, now = D.now) {
    if (e.type === "launch") return launchWhen(e);
    if (isUpcoming(e, now)) {
      const dd = dayIndex(e.s) - dayIndex(now);
      const head = dd <= 0 ? "오늘 시작" : dd === 1 ? "내일 시작" : `D-${dd}`;
      return { text: head, sub: `${when(e, "start")} 시작`, hot: dd <= 1 };
    }
    if (e.e && e.e > now) {
      if (e.type === "broadcast") return { text: "방송 중", sub: dateLabel(e.s), hot: true };
      const ms = e.e - now;
      const dd = dayIndex(e.e) - dayIndex(now);
      const text = ms < DAY ? (ms < 3600e3 ? "곧 마감" : `${Math.floor(ms / 3600e3)}시간 남음`)
        : dd === 1 ? "내일 마감" : `${dd}일 남음`;
      return { text, sub: `${when(e, "end")} 마감`, hot: ms < 3 * DAY };
    }
    return { text: "종료", sub: e.e ? `${dateLabel(e.e)} 종료` : dateLabel(e.s), hot: false };
  }

  function launchWhen(e) {
    const prec = e.date_precision || "day";
    if (prec === "none") return { text: "날짜 미정", sub: "", hot: false, tbd: true };
    const p = parts(e.s);
    if (prec === "year") return { text: `${p.year}년`, sub: "", hot: false };
    if (prec === "month") return { text: `${p.year}.${p.month}`, sub: "", hot: false };
    const dd = dayIndex(e.s) - dayIndex(D.now);
    return { text: dd > 0 ? `D-${dd}` : dd === 0 ? "오늘" : "출시됨", sub: `${p.year}.${p.month}.${p.day}`, hot: dd >= 0 && dd <= 7 };
  }

  // ---------- 표시 ----------
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const short = g => SHORT[g] || g;
  const meta = g => D.games[g] || null;
  // 채널 아이콘 원본은 800px(개당 약 170KB)다. 쓰는 자리는 커야 48px 이라 96px 로 받는다.
  const small = (u, px = 96) => String(u || "").replace(/=s\d+-/, `=s${px}-`);

  function title(e) {
    const t = String(e.title || "").replace(/^\[(픽업|예측)\]\s*/, "");
    if (e.type === "banner" && t.includes("방송 확정 전")) return "다음 픽업 (미공개)";
    return t;
  }
  function gamesOf(e) { return Array.isArray(e.games) && e.games.length ? e.games : [e.game]; }

  function chip(g) {
    const m = meta(g);
    const img = m && m.avatar ? `<img src="${esc(small(m.avatar))}" alt="" loading="lazy">` : "";
    return `<span class="game-chip">${img}<span>${esc(short(g))}</span></span>`;
  }

  // opt.wide: 화면을 넓게 채우는 칸(대표 창·신규 픽업·다가오는 픽업의 큰 칸).
  // 캐릭터 그림이 쇼츠·아이콘뿐이면 수집기가 단 가로 예비(버전 PV)를 대신 쓴다.
  function media(e, opt = {}) {
    const m = meta(e.game) || meta(gamesOf(e)[0]);
    const art = m && (m.banner || m.avatar);
    let im = e.image || {};
    if (opt.wide && im.wide && (im.short || im.src)) im = { yt: im.wide };
    if (im.yt) {
      const id = esc(im.yt);
      // 작은 카드에 1280px 그림을 받으면 첫 화면이 3.5MB 가 된다. 넓은 칸과 쇼츠(가운데만
      // 잘라 써서 해상도가 필요)만 큰 그림을 쓴다. sddefault 는 위아래 띠가 있는 4:3 이라
      // 16:9 칸에 채우면 띠만 잘린다.
      const src = `https://i.ytimg.com/vi/${id}/${opt.wide || im.short ? "maxresdefault" : "sddefault"}.jpg`;
      const low = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
      const fb = `this.onerror=null;this.src='https://i.ytimg.com/vi/${id}/hqdefault.jpg'`;
      // 쇼츠는 세로 영상이라 썸네일 가운데만 그림이다. 같은 그림을 흐리게 깔고
      // 가운데 세로 부분만 잘라 세운다.
      if (im.short) return `<img class="backdrop" src="${low}" alt="" loading="lazy">
        <img class="portrait" src="${src}" alt="" loading="lazy" onerror="${fb}">`;
      return `<img class="cover" loading="lazy" alt="" src="${src}" onerror="${fb}">`;
    }
    // 행사 그림(공지 대표 그림·공식 포스터)과 공지의 픽업 그림(cover)은 그대로 채운다. 아래 아이콘 방식은
    // HoYoLAB 캐릭터 정사각 아이콘용이라, 포스터가 작은 네모로 줄어들었다.
    if (im.src && (e.type === "event" || im.cover)) return `<img class="cover" src="${esc(im.src)}" alt="" loading="lazy">`;
    if (im.src) {
      const back = art ? `<img class="backdrop" src="${esc(art)}" alt="" loading="lazy">` : "";
      return `${back}<img class="icon" src="${esc(im.src)}" alt="" loading="lazy">`;
    }
    if (art) return `<img class="cover" src="${esc(art)}" alt="" loading="lazy">`;
    // 수집 게임이 아닌 행사(이터널 리턴·기타)는 그림이 없다. 빈 검은 칸 대신 종류 아이콘.
    const icon = { event: "ph-storefront", broadcast: "ph-broadcast", banner: "ph-sparkle" }[e.type] || "ph-calendar-blank";
    return `<div class="blank"><i class="ph ${icon}" aria-hidden="true"></i></div>`;
  }

  // 일정을 누르면 상세 창(sheet.js)이 열린다. 주소는 그대로 두어 새 탭 열기(Ctrl·가운데 단추)와
  // 스크립트가 없는 경우에도 갈 곳이 있다. 여러 일정이 한 줄이면 uid 를 모두 적는다.
  function at(...es) {
    return `href="${esc(link(es[0]))}" target="_blank" rel="noopener" data-e="${esc(es.map(e => e.uid).join(" "))}" aria-haspopup="dialog"`;
  }

  // 추정으로 채운 시각인가. 수동은 guess 로 적고, 공식 가이드처럼 날짜만 아는 것은 *_confirmed 가 false 다.
  function guessed(e, side) {
    return !e.predicted && ((e.guess || []).includes(side) || e[`${side}_confirmed`] === false);
  }
  // '12.23 (수) 12:00쯤'. 시각이 안 나오는 날짜(0시)에는 붙이지 않는다.
  function when(e, side) {
    const d = side === "start" ? e.s : e.e, t = dateLabel(d);
    return t + (guessed(e, side) && t !== dateLabel(d, false) ? "쯤" : "");
  }

  function link(e) {
    const m = meta(e.game), im = e.image || {};
    // 콜라보·행사는 주소 대신 수집기가 찾은 공지 글(image.page)이 있을 수 있다.
    // 공지 주소가 없으면 그 캐릭터 영상으로. 채널 첫 화면으로 보내면 다시 찾아야 한다.
    return e.url || im.page || (im.yt && `https://www.youtube.com/watch?v=${im.yt}`) || (m && m.channel) || "#";
  }

  const TYPE_LABEL = { banner: "픽업", broadcast: "방송", event: "행사" };
  const HOLO = `<span class="foil" aria-hidden="true"></span><span class="glare" aria-hidden="true"></span>`;

  function flags(e, opt = {}) {
    return [e.new_char ? `<span class="flag new">신규</span>` : "",
            opt.kind ? `<span class="flag kind">${TYPE_LABEL[e.type] || ""}</span>` : "",
            e.predicted ? `<span class="flag pred">예측</span>` : ""].join("");
  }

  function card(e, opt = {}) {
    const t = timing(e);
    const ver = e.version_name ? `<div class="card-sub">${esc(e.version_name)}</div>` : "";
    const range = e.type === "event" && e.e ? `<div class="card-sub">${shortDate(e.s)} - ${shortDate(e.e)}</div>` : "";
    return `<a class="card reveal${e.new_char ? " holo" : ""}" ${at(e)} style="--i:${opt.i || 0};${gvar(e.game)}">
      <div class="media">${media(e, opt)}${e.new_char ? HOLO : ""}</div>
      <div class="card-body">
        <div class="meta">${chip(e.game)}<span class="dd${t.hot ? " hot" : ""}">${esc(t.text)}</span></div>
        <div class="card-title">${esc(title(e))}</div>
        ${ver}${range}
        <div class="date"><span>${esc(t.sub)}</span>${flags(e, opt)}</div>
      </div></a>`;
  }

  function feature(e) {
    const t = timing(e);
    return `<a class="card feature reveal${e.new_char ? " holo" : ""}" ${at(e)} style="${gvar(e.game)}">
      <div class="media">${media(e, { wide: true })}<div class="scrim"></div>${e.new_char ? HOLO : ""}</div>
      <div class="over">
        <div>${chip(e.game)}</div>
        <div class="card-title">${esc(title(e))}</div>
        <div class="meta"><span class="card-sub">${esc(e.version_name || t.sub)}</span>
          <span class="dd${t.hot ? " hot" : ""}">${esc(t.text)}</span></div>
      </div></a>`;
  }

  function row(e, i = 0) {
    const t = timing(e);
    const p = parts(e.s);
    const date = e.type === "event" && e.e
      ? `<b>${shortDate(e.s)}</b>${shortDate(e.e)} 까지`
      : `<b>${p.month}.${p.day}</b>${p.weekday} ${p.hour}:${p.minute}`;
    return `<a class="row reveal" ${at(e)} style="--i:${i};${gvar(e.game)}">
      <div class="media">${media(e)}</div>
      <div><div class="t">${esc(title(e))}</div><div class="s"><span class="g">${esc(short(e.game))}</span> · <span class="dd${t.hot ? " hot" : ""}">${esc(t.text)}</span></div></div>
      <div class="date">${date}</div></a>`;
  }

  function launchCard(e, i = 0) {
    const w = launchWhen(e);
    const m = meta(e.game);
    const img = m && m.avatar ? `<img src="${esc(small(m.avatar))}" alt="" style="width:30px;height:30px;border-radius:50%">` : "";
    return `<button type="button" data-e="${esc(e.uid)}" aria-haspopup="dialog" class="launch reveal${w.tbd ? " tbd" : ""}" style="--i:${i};${gvar(e.game)}">
      <div style="display:flex;gap:10px;align-items:center">${img}<div class="n">${esc(e.game)}</div></div>
      <div class="d"><span>${esc(w.sub || "출시")}</span><b>${esc(w.text)}</b></div></button>`;
  }

  function gameTile(g, i = 0) {
    const m = meta(g) || {};
    const live = D.events.filter(e => e.type === "banner" && gamesOf(e).includes(g) && isLive(e)).length;
    const next = D.events.filter(e => e.type === "banner" && gamesOf(e).includes(g) && isUpcoming(e)).length;
    const art = m.banner ? `style="background-image:url('${esc(m.banner)}')"` : "";
    const av = m.avatar ? `<img src="${esc(small(m.avatar))}" alt="" loading="lazy">` : "";
    const href = m.key ? `game.html?g=${encodeURIComponent(m.key)}` : `schedule.html`;
    return `<div class="tile">${m.key ? pinButton(g) : ""}<a class="game-tile reveal" href="${href}" style="--i:${i};${gvar(g)}">
      <div class="art" ${art}></div>
      <div class="info">${av}<div><div class="name">${esc(g)}</div>
      <div class="count">진행 중 ${live} · 예정 ${next}</div></div></div></a></div>`;
  }

  // ---------- 티켓 (콜라보·행사) ----------
  function ticket(e, i = 0) {
    const t = timing(e);
    const live = isLive(e);
    const days = e.e ? Math.max(1, dayIndex(e.e) - dayIndex(e.s) + 1) : 1;
    const dd = dayIndex(e.s) - dayIndex(D.now);
    const kind = /콜라보/.test(e.title || "") ? "COLLAB" : "EVENT";
    const left = live ? (e.e ? Math.max(0, dayIndex(e.e) - dayIndex(D.now)) : 0) : dd;
    // 0일 남음·0일 뒤 시작 대신 '오늘 마감'·'오늘 시작'.
    const big = left > 0 ? left : "오늘";
    const cap = left > 0 ? (live ? "일 남음" : "일 뒤 시작") : (live ? "마감" : "시작");
    // 공지 대표 그림이 있으면 티켓 위쪽에 사진처럼 붙인다.
    const shot = e.image && e.image.src
      ? `<a class="shot" ${at(e)} tabindex="-1" aria-hidden="true"><img src="${esc(e.image.src)}" alt="" loading="lazy"></a>` : "";
    return `<div class="ticket reveal${shot ? " has-shot" : ""}" style="--i:${i};${gvar(e.game)}">
      <div class="main">${shot}
        <div class="line"><span>${kind} · ${esc(short(e.game))}</span><b>${live ? "진행 중" : esc(t.text)}</b></div>
        <div class="tt"><a ${at(e)}>${esc(title(e))}</a></div>
        <div class="grid4">
          <div><small>시작</small><span>${esc(dateLabel(e.s, false))}</span></div>
          <div><small>종료</small><span>${e.e ? esc(dateLabel(e.e, false)) : "미정"}</span></div>
          <div><small>기간</small><span>${days}일</span></div>
        </div>
      </div>
      <div class="stub" aria-hidden="true">
        <div class="band">${esc(short(e.game))}</div>
        <div class="big">${big}</div><div class="cap">${cap}</div><div class="code"></div>
      </div></div>`;
  }

  // 그루터기를 오른쪽으로 끌어 뜯으면 날아가고, 잠시 뒤 다시 인쇄된다 (장난감 같은 손맛).
  function bindTickets(root = document) {
    root.querySelectorAll(".ticket .stub").forEach(stub => {
      let x0 = 0, y0 = 0, on = false;
      stub.addEventListener("pointerdown", ev => {
        on = true; x0 = ev.clientX; y0 = ev.clientY;
        stub.setPointerCapture(ev.pointerId); stub.classList.add("drag");
      });
      stub.addEventListener("pointermove", ev => {
        if (!on) return;
        const dx = Math.max(0, ev.clientX - x0), dy = (ev.clientY - y0) * .3;
        stub.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 14}deg)`;
      });
      const end = ev => {
        if (!on) return;
        on = false; stub.classList.remove("drag");
        const dx = ev.clientX - x0;
        stub.style.transform = "";
        if (dx > 70) {
          stub.classList.add("torn");
          setTimeout(() => {
            stub.classList.add("reprint"); stub.classList.remove("torn");
            // 화면 갱신(rAF)은 숨겨진 탭에서 멈춰 투명한 채 남았다. 짧은 타이머로 푼다.
            setTimeout(() => stub.classList.remove("reprint"), 40);
          }, 650);
        }
      };
      stub.addEventListener("pointerup", end);
      stub.addEventListener("pointercancel", end);
    });
  }

  // 홀로그램: 포인터 위치를 광택·기울기 값으로. 프레임마다 한 번만 적는다.
  function bindHolo(root = document) {
    if (!matchMedia("(hover: hover)").matches) return;
    let pending = null, scheduled = false;
    root.addEventListener("pointermove", ev => {
      const el = ev.target.closest && ev.target.closest(".holo");
      if (!el) return;
      pending = [el, ev.clientX, ev.clientY];
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        const [card, cx, cy] = pending;
        const r = card.querySelector(".media").getBoundingClientRect();
        const x = Math.min(1, Math.max(0, (cx - r.left) / r.width));
        const y = Math.min(1, Math.max(0, (cy - r.top) / r.height));
        card.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
        card.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
        card.style.setProperty("--rx", `${((.5 - y) * 10).toFixed(2)}deg`);
        card.style.setProperty("--ry", `${((x - .5) * 12).toFixed(2)}deg`);
      });
    }, { passive: true });
  }

  // 대표 그림 여는 연출. 접속(탭)마다 한 번, 그림이 온 뒤에 시작한다.
  // 예전에는 스크롤로 열어서 일정이 첫 화면에 없었다. 이제 일정은 처음부터 옆에 있다.
  function openArt(el) {
    let seen = false;
    try { seen = sessionStorage.getItem("gsched-open") === "1"; sessionStorage.setItem("gsched-open", "1"); } catch (e) {}
    if (seen || location.hash || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const img = el.querySelector(".media img:last-of-type");
    const go = () => { el.classList.remove("closed"); el.classList.add("opening"); };
    el.classList.add("closed");
    if (!img || img.complete) { requestAnimationFrame(go); return; }
    const t = setTimeout(go, 1500);          // 그림이 늦어도 창은 연다
    img.addEventListener("load", () => { clearTimeout(t); go(); }, { once: true });
  }

  // ---------- 오늘·내일 목록 ----------
  // 마감·시작·방송을 시각 순으로 늘어놓는다. 같은 게임이 같은 시각에 여럿이면 한 줄로 묶는다
  // (스타레일은 배너 둘이 한꺼번에 바뀐다).
  function moments(now = D.now) {
    const out = [];
    for (const e of D.events) {
      if (e.type === "launch") { if ((e.date_precision || "day") === "day" && dayIndex(e.s) >= dayIndex(now)) out.push({ at: e.s, verb: "출시", e }); continue; }
      if (e.s > now) out.push({ at: e.s, verb: e.type === "broadcast" ? "방송" : "시작", e });
      else if (e.type !== "broadcast" && e.e && e.e > now) out.push({ at: e.e, verb: "마감", e });
    }
    const by = new Map();
    for (const m of out) {
      const k = [m.at.getTime(), m.verb, m.e.game].join("|");
      if (by.has(k)) by.get(k).list.push(m.e); else by.set(k, { at: m.at, verb: m.verb, game: m.e.game, list: [m.e] });
    }
    return [...by.values()].sort((a, b) => a.at - b.at || (pins.has(b.game) - pins.has(a.game)));
  }

  // 사흘 치를 보여주되, 한가한 때에도 넷은 채우고 바쁜 때에도 max 줄을 넘지 않는다.
  function agenda(max = 7) {
    const all = moments(), today = dayIndex(D.now);
    const near = all.filter(m => dayIndex(m.at) - today < 3);
    const list = (near.length >= 4 ? near : all.slice(0, 4)).slice(0, max);
    const days = new Map();
    for (const m of list) { const d = dayIndex(m.at); if (!days.has(d)) days.set(d, []); days.get(d).push(m); }
    const html = [...days].map(([d, ms]) => {
      const p = parts(ms[0].at), date = `${p.month}.${p.day} (${p.weekday})`;
      const name = d === today ? "오늘" : d === today + 1 ? "내일" : date;
      return `<section class="ag-day"><h2>${name}${name === date ? "" : `<small>${date}</small>`}</h2><ul>${ms.map(m => {
        const t = parts(m.at), g = meta(m.game), hm = `${t.hour}:${t.minute}`;
        const hot = m.verb === "마감" && d - today <= 1, pred = m.list.every(e => e.predicted);
        const av = g && g.avatar ? `<img src="${esc(small(g.avatar))}" alt="">` : `<i class="ph ph-calendar-blank" aria-hidden="true"></i>`;
        return `<li><a ${at(...m.list)} style="${gvar(m.game)}">
          <time datetime="${m.at.toISOString()}">${hm === "00:00" ? "" : hm}</time>${av}
          <span class="w"><b>${esc(m.list.map(title).join(" / "))}</b><small>${esc(short(m.game))}${pred ? " · 예측" : m.list.some(e => guessed(e, m.verb === "마감" ? "end" : "start")) && hm !== "00:00" ? " · 시각 추정" : ""}</small></span>
          <span class="v${hot ? " hot" : ""}">${m.verb}</span></a></li>`; }).join("")}</ul></section>`;
    }).join("");
    return { html, shown: list.length, more: Math.max(0, near.length - list.length) };
  }

  // ---------- 공용 ----------
  function reveal(root = document) {
    const els = root.querySelectorAll(".reveal:not(.in)");
    if (!("IntersectionObserver" in window)) { els.forEach(el => el.classList.add("in")); return; }
    const io = new IntersectionObserver(list => {
      for (const it of list) if (it.isIntersecting) { it.target.classList.add("in"); io.unobserve(it.target); }
    }, { rootMargin: "0px 0px -8% 0px" });
    els.forEach(el => io.observe(el));
  }

  // 캘린더 구독: 전체 또는 게임 하나를 고른다. 구독한 캘린더는 일정이 바뀌면 함께 바뀐다.
  // 정적 사이트라 '고른 게임 여럿을 한 캘린더로' 는 못 한다. 게임마다 따로 구독한다.
  function subscribe(first) {
    const el = document.querySelector("#subscribe .ics");
    if (!el || !Object.keys(D.games).length) return;      // 데이터를 못 읽으면 html 에 적힌 전체 주소가 남는다
    const list = [["", "전체"]].concat(D.order.filter(meta).map(g => [meta(g).key, short(g)]));
    let key = first && meta(first) ? meta(first).key : "";
    // 전체 캘린더에 안 들어 있는 게임 (한 게임의 다른 서버). 따로 구독해야 한다고 알려 준다.
    const apart = D.order.filter(g => meta(g) && meta(g).apart).map(short);
    const draw = () => {
      const url = new URL(key ? `ics/${key}.ics` : "schedule.ics", location.href.split("#")[0]).href;
      const cal = url.replace(/^https?:/, "webcal:");
      el.innerHTML = `<h2>캘린더 구독</h2>
        <p>일정이 바뀌면 캘린더에도 반영됩니다. 여러 게임을 보려면 게임마다 구독해 주세요.${!key && apart.length ? ` ${esc(apart.join(", "))} 일정은 전체에 들어 있지 않으니 따로 구독해 주세요.` : ""}</p>
        <div class="pick" role="group" aria-label="구독할 게임">${list.map(([k, n]) => `<button type="button" data-cal="${esc(k)}" aria-pressed="${k === key}">${esc(n)}</button>`).join("")}</div>
        <div class="sub-act"><a class="btn btn-main btn-sm" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(cal)}" target="_blank" rel="noopener">구글 캘린더</a>
          <a class="btn btn-ghost btn-sm" href="${esc(cal)}">애플·아웃룩</a>
          <button class="btn btn-ghost btn-sm" id="copy-ics" type="button" data-url="${esc(url)}">주소 복사</button></div>
        <code>${esc(url.replace(/^https?:\/\//, ""))}</code>`;
    };
    draw();
    el.addEventListener("click", ev => {
      const b = ev.target.closest("[data-cal]");
      if (b) { key = b.dataset.cal; draw(); el.querySelector(`[data-cal="${key}"]`).focus({ preventScroll: true }); }
    });
  }

  function footer(game) {
    subscribe(game);
    const el = document.getElementById("updated");
    if (el && D.status && D.status.checked_at) el.textContent = `${dateLabel(new Date(D.status.checked_at))} 갱신`;
    const box = document.getElementById("subscribe");
    if (box) box.addEventListener("click", async ev => {
      const btn = ev.target.closest("#copy-ics");
      if (!btn) return;
      const url = btn.dataset.url || new URL("schedule.ics", location.href).href;
      try { await navigator.clipboard.writeText(url); btn.textContent = "복사했습니다"; } catch (e) { prompt("캘린더 주소", url); }
    });
  }

  // 내비게이션: 조금이라도 내리면 바탕과 아래 선을 깐다.
  const nav = document.querySelector(".nav");
  if (nav) {
    const navScroll = () => nav.classList.toggle("scrolled", scrollY > 8);
    addEventListener("scroll", navScroll, { passive: true });
    navScroll();
  }

  window.App = { D, load, gvar, gcolor, ticket, bindTickets, bindHolo, openArt, moments, agenda, media, HOLO, timing, isLive, isUpcoming, card, feature, row, launchCard, gameTile,
    pins, pinned, mineFirst, pinButton, link, at, guessed, when, small, title, gamesOf, short, meta, chip, esc, reveal, footer, dateLabel, shortDate, dayIndex, parts, store, MISC };
})();
