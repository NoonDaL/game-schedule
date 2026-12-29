/* 타임라인: 게임마다 한 줄, 픽업 기간을 막대로. 겹치는 기간과 바뀌는 날을 견주는 화면이다.
   app.js 의 App 을 쓴다. 배치 계산(range·lanes)은 DOM 없이 돌아 검사(tests/)에서 그대로 부른다. */
(() => {
  "use strict";
  const A = window.App, DAY = 86400000;
  const MAX_DAYS = 56;      // 이보다 먼 일정은 오른쪽 끝에서 잘린다
  const BEFORE = 1;         // 오늘 앞에 보여줄 날 수
  const TIGHT_DAYS = 5;     // 이보다 짧은 막대에는 이름이 안 들어간다
  const SHORT_DAYS = 9;     // 이보다 짧으면(블루 아카이브의 7일 픽업, 곧 끝나는 픽업) 날짜를 빼고 이름만 쓴다
  const POINT_DAYS = 9;     // 끝이 없는 일정(방송·예매 시작) 이름표가 차지하는 폭. 이보다 넓게 그리면 같은 줄의 다음 막대를 덮는다

  const midnight = i => new Date(i * DAY - 9 * 3600e3);          // KST 날짜 번호 → 그날 0시
  const isPoint = e => !e.e || e.type === "broadcast";

  function range(events, now) {
    const from = A.dayIndex(now) - BEFORE;
    const last = Math.max(from + 28, ...events.map(e => A.dayIndex(isPoint(e) ? e.s : e.e) + (isPoint(e) ? POINT_DAYS : 1)));
    let days = Math.min(MAX_DAYS, last - from);
    // 오른쪽 끝에 걸쳐 시작하는 일정은 이름이 잘린다. 읽을 만큼만 더 늘린다.
    for (const s of events.map(e => A.dayIndex(e.s) - from)) if (s < MAX_DAYS && s + 8 > days) days = s + 8;
    return { from, days, t0: midnight(from).getTime() };
  }

  // 겹치는 일정은 아래 줄로. 먼저 시작한 것부터 빈 줄에 넣는다.
  function lanes(events, r) {
    const ends = [], out = [];
    const sorted = events.slice().sort((a, b) => a.s - b.s || (b.e || 0) - (a.e || 0));
    for (const e of sorted) {
      const s = Math.max(0, (e.s - r.t0) / DAY);
      const cut = (e.s - r.t0) / DAY < 0;
      const end = isPoint(e) ? s + POINT_DAYS : Math.min(r.days, (e.e - r.t0) / DAY);
      if (s >= r.days || end <= 0) continue;
      const tight = !isPoint(e) && end - s < TIGHT_DAYS;
      // 이틀짜리 행사처럼 짧은 막대는 이름을 막대 오른쪽에 쓰고 그 자리까지 비워 둔다.
      // 곧 끝나는 막대(cut)는 바로 뒤에 다음 픽업이 오니 그림만 두고, 이름은 위쪽 마감 줄이 맡는다.
      const stop = tight && !cut ? s + POINT_DAYS : end;
      let k = ends.findIndex(x => x <= s + 1e-6);
      if (k < 0) k = ends.length;
      ends[k] = stop;
      out.push({ e, s, w: Math.min(end, r.days) - s, lane: k, cut, tight, more: !isPoint(e) && (e.e - r.t0) / DAY > r.days });
    }
    return { items: out, count: Math.max(1, ends.length) };
  }

  const pct = (x, r) => (100 * x / r.days).toFixed(3) + "%";

  function bar(it, r) {
    const { e } = it, t = A.timing(e), name = A.title(e);
    const point = isPoint(e);
    const cls = ["bar", point && "point", e.predicted && "pred", e.new_char && "new", it.cut && "cut", it.more && "more", it.tight ? (it.cut ? "tight" : "spill") : !point && it.w < SHORT_DAYS && "short"].filter(Boolean).join(" ");
    const when = point ? A.when(e, "start") : `${A.when(e, "start")} ~ ${A.when(e, "end")}`;
    const im = e.image && e.image.yt ? `<img src="https://i.ytimg.com/vi/${A.esc(e.image.yt)}/mqdefault.jpg" alt="" loading="lazy">` : "";
    const tags = [e.new_char && "신규", e.predicted && "예측"].filter(Boolean).join(", ");
    const tail = point ? A.shortDate(e.s) : A.isLive(e) ? t.text : `${A.shortDate(e.s)} 시작`;
    return `<a class="${cls}" ${A.at(e)}
      style="left:${pct(it.s, r)};${point ? `max-width:min(260px, ${pct(POINT_DAYS, r)});` : `width:${pct(it.w, r)};`}--lane:${it.lane}"
      title="${A.esc(`${name}\n${when}${tags ? `\n${tags}` : ""}`)}"
      aria-label="${A.esc(`${A.short(e.game)} ${name}, ${when}${tags ? `, ${tags}` : ""}`)}"><span class="in">${im}<b>${A.esc(name)}</b><small class="${t.hot ? "hot" : ""}">${A.esc(tail)}</small></span></a>`;
  }

  function axis(r) {
    const out = [];
    for (let i = 0; i < r.days; i++) {
      const p = A.parts(midnight(r.from + i));
      if (p.weekday !== "월" || i < BEFORE + 3 || r.days - i < 2) continue;   // '오늘' 과 겹치는 날짜는 뺀다
      out.push(`<span style="left:${pct(i, r)}">${p.month}.${p.day}</span>`);
    }
    return out.join("");
  }
  const weeks = r => Array.from({ length: r.days }, (_, i) => i)
    .filter(i => i && A.parts(midnight(r.from + i)).weekday === "월")
    .map(i => `<i style="left:${pct(i, r)}"></i>`).join("");

  // 새 픽업이 둘 이상 열리는 날. 재화를 어디에 쓸지 정하는 날이라 눈금 줄에 따로 센다.
  function starts(events, r) {
    const by = new Map();
    for (const e of events) if (e.type === "banner" && e.s > A.D.now) {
      const i = A.dayIndex(e.s) - r.from;
      if (i >= 0 && i < r.days) by.set(i, (by.get(i) || 0) + 1);
    }
    return [...by].filter(([, n]) => n > 1).map(([i, n]) => {
      const p = A.parts(midnight(r.from + i));
      return `<span style="left:${pct(i, r)}" title="${p.month}.${p.day} 픽업 ${n}개 시작"><span class="vh">${p.month}월 ${p.day}일 픽업 </span>${n}개</span>`;
    }).join("");
  }

  // 사흘 안에 끝나는 픽업. 막대가 짧아 이름이 안 들어가는데 가장 급한 정보라 글로 따로 적는다.
  function closing(events) {
    const now = A.D.now;
    const list = events.filter(e => e.type === "banner" && A.isLive(e, now) && e.e && e.e - now < 3 * DAY).sort((a, b) => a.e - b.e);
    if (!list.length) return "";
    return `<div class="tl-closing"><h2>마감 임박</h2><ul>${list.map(e => `<li style="${A.gvar(e.game)}"><a ${A.at(e)}><em>${A.esc(A.short(e.game))}</em> ${A.esc(A.title(e))} <b>${A.esc(A.timing(e).text)}</b></a></li>`).join("")}</ul></div>`;
  }

  function render(root, events) {
    const old = root.querySelector(".tl"), keep = old ? old.scrollLeft : 0;
    const r = range(events, A.D.now);
    const nowX = pct((A.D.now - r.t0) / DAY, r);
    const rows = A.D.order.map(g => {
      const list = events.filter(e => e.game === g);
      if (!list.length) return "";
      const l = lanes(list, r);
      if (!l.items.length) return "";
      const m = A.meta(g);
      const name = `${m && m.avatar ? `<img src="${A.esc(A.small(m.avatar))}" alt="" loading="lazy">` : ""}<span>${A.esc(A.short(g))}</span>`;
      return `<div class="tl-row" data-g="${A.esc(g)}" style="--n:${l.count};${A.gvar(g)}">
        <div class="tl-name">${A.pinButton(g)}${m ? `<a href="game.html?g=${encodeURIComponent(m.key)}">${name}</a>` : `<span class="nolink">${name}</span>`}</div>
        <div class="tl-lane">${weeks(r)}${l.items.map(it => bar(it, r)).join("")}</div></div>`;
    }).join("");
    root.innerHTML = `${closing(events)}<div class="tl" role="region" aria-label="픽업 타임라인" tabindex="0"><div class="tl-in" style="--days:${r.days}">
      <div class="tl-head"><div class="tl-name">픽업 시작</div><div class="tl-axis">${axis(r)}<em style="left:${nowX}">오늘</em><div class="tl-starts">${starts(events, r)}</div></div></div>
      <div class="tl-rows">${rows}<div class="tl-now" style="--x:${((A.D.now - r.t0) / DAY / r.days).toFixed(5)}"></div></div></div></div>
      <div class="tl-key"><span><i class="k new"></i>신규</span><span><i class="k"></i>복각·기타</span><span><i class="k pred"></i>예측</span><span class="tip">별을 누르면 그 게임이 모든 화면에서 맨 앞에 옵니다.</span></div>`;
    root.querySelector(".tl").scrollLeft = keep;
  }

  window.Timeline = { render, range, lanes, isPoint };
})();
