/* 상세 창: 일정을 누르면 기간·근거·확정 여부를 보여주고, 공지와 캘린더로 이어 준다.
   data-e="uid" 가 달린 것은 무엇이든 연다 (app.js 의 at()). 주소 뒤에 #d=... 가 붙어서
   뒤로 가기로 닫히고, 그 주소를 보내면 받는 사람도 같은 창이 열린다. */
(() => {
  "use strict";
  const A = window.App, esc = A.esc, DAY = 86400000;
  const byId = id => A.D.events.find(e => key(e) === id);
  const key = e => String(e.uid).replace(/@gameschedule$/, "");

  const dlg = document.createElement("dialog");
  dlg.className = "sheet";
  dlg.setAttribute("aria-labelledby", "sheet-title");
  document.body.append(dlg);
  let ids = [];

  // ---------- 내용 ----------
  function state(e) {
    if (e.type === "launch") {
      const p = e.date_precision || "day";
      return p === "day" && !e.predicted ? ["확정", ""] : ["미정", p === "none" ? "출시일이 아직 발표되지 않았습니다." : "정확한 날짜는 아직 발표되지 않았습니다."];
    }
    if (e.predicted) return ["예측", "공식 발표 전이라 날짜나 캐릭터가 바뀔 수 있습니다."];
    const g = [A.guessed(e, "start") && "시작", e.e && A.guessed(e, "end") && "마감"].filter(Boolean);
    return g.length ? ["시각 추정", `${g.join(", ")} 시각은 이전 일정에 맞춰 추정했습니다.`] : ["확정", ""];
  }

  function basis(e) {
    if (e.basis) return e.basis;
    if (e.url_kind === "쇼케이스" && !e.predicted) return "공식 쇼케이스 영상";
    if (e.source === "official") return "공식 공지";
    if (e.source === "hoyolab") return "HoYoLAB 일정 데이터";
    if (e.source === "youtube") return "공식 유튜브";
    if (e.source === "cycle" || e.source === "showcase") return "이전 픽업 주기로 계산";
    if (e.url) return "공식 공지";
    return e.type === "launch" ? "" : "직접 확인";
  }

  function out(e) {
    const m = A.meta(e.game), im = e.image || {};
    if (e.url) return [e.url, e.url_kind === "예매" ? "예매하기" : e.url_kind === "쇼케이스" ? "쇼케이스 보기" : e.url_kind === "일본 공지" ? "일본 공지 보기" : "공지 보기"];
    if (im.page) return [im.page, "공지 보기"];
    if (im.yt) return [`https://www.youtube.com/watch?v=${im.yt}`, "영상 보기"];
    return m && m.channel ? [m.channel, "유튜브 채널"] : null;
  }

  // 픽업은 0시에 열리지 않는다. 0시로 저장된 것은 시각을 모르는 것이다.
  function line(e, side) {
    const d = side === "start" ? e.s : e.e, t = A.when(e, side);
    const none = e.type === "banner" && t === A.dateLabel(d, false) ? " <small>시각 미공개</small>" : "";
    return esc(t) + none;
  }

  function next(e) {
    if (e.type !== "banner" || !e.e) return null;
    return A.D.events.filter(x => x.type === "banner" && x.game === e.game && x.uid !== e.uid && x.s >= e.e - DAY)
      .sort((a, b) => a.s - b.s)[0] || null;
  }

  function dated(e) { return e.type !== "launch" || (e.date_precision || "day") === "day"; }

  function body(e) {
    const now = A.D.now, t = A.timing(e), [st, why] = state(e), b = basis(e), o = out(e), n = next(e), m = A.meta(e.game);
    const launch = e.type === "launch", live = A.isLive(e) && e.e;
    const rows = [];
    if (launch) { if (dated(e)) rows.push(["출시", line(e, "start")]); }
    else {
      rows.push([e.e && e.type !== "broadcast" ? "시작" : "일시", line(e, "start")]);
      if (e.e && e.type !== "broadcast") {
        rows.push(["마감", line(e, "end")]);
        rows.push(["기간", `${Math.max(1, A.dayIndex(e.e) - A.dayIndex(e.s) + (e.type === "event" ? 1 : 0))}일`]);
      }
    }
    rows.push(["상태", `<b class="st${st === "확정" ? "" : " soft"}">${st}</b>${why ? `<small class="why">${esc(why)}</small>` : ""}`]);
    if (b) rows.push(["근거", esc(b)]);
    const done = live ? Math.min(1, (now - e.s) / (e.e - e.s)) : 0;
    const tabs = ids.length > 1 ? `<div class="sheet-tabs">${ids.map(i => byId(i)).filter(Boolean).map(x =>
      `<button type="button" data-tab="${esc(key(x))}" aria-pressed="${x === e}">${esc(A.title(x))}</button>`).join("")}</div>` : "";
    return `<div class="sheet-in" style="${A.gvar(e.game)}">
      <div class="media">${A.media(e, { wide: true }).replaceAll('loading="lazy"', "")}</div>
      <button type="button" class="sheet-x" data-close aria-label="닫기"><i class="ph ph-x" aria-hidden="true"></i></button>
      <div class="sheet-body">${tabs}
        <div class="sheet-top">${A.chip(e.game)}<span class="dd${t.hot ? " hot" : ""}">${esc(t.text)}</span></div>
        <h2 id="sheet-title">${esc(launch ? e.game : A.title(e))}</h2>
        ${e.version_name ? `<p class="sheet-ver">${esc(e.version_name)}</p>` : ""}
        ${live ? `<div class="sheet-bar" aria-hidden="true"><i style="width:${(done * 100).toFixed(1)}%"></i></div>` : ""}
        <dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
        ${e.detail ? `<p class="sheet-text">${esc(e.detail)}</p>` : ""}
        <div class="sheet-act">
          ${o ? `<a class="btn btn-main btn-sm" href="${esc(o[0])}" target="_blank" rel="noopener">${o[1]} <i class="ph ph-arrow-up-right" aria-hidden="true"></i></a>` : ""}
          ${dated(e) ? `<a class="btn btn-ghost btn-sm" href="${esc(google(e))}" target="_blank" rel="noopener">구글 캘린더에 추가</a>
          <button type="button" class="btn btn-ghost btn-sm" data-ics>캘린더 파일 저장</button>` : ""}
        </div>
        ${n ? `<button type="button" class="sheet-next" data-tab="${esc(key(n))}"><small>이어지는 픽업</small><b>${esc(A.title(n))}</b><span>${esc(A.shortDate(n.s))} 시작${n.predicted ? " · 예측" : ""}</span></button>` : ""}
        ${m ? `<a class="more" href="game.html?g=${encodeURIComponent(m.key)}">${esc(A.short(e.game))} 전체 일정 <i class="ph ph-arrow-right" aria-hidden="true"></i></a>` : ""}
      </div></div>`;
  }

  // ---------- 캘린더 ----------
  const stamp = d => d.toISOString().replace(/[-:]|\.\d+/g, "");
  function span(e) {
    if (e.type === "launch") {                       // 출시는 하루짜리
      const p = A.parts(e.s), a = `${p.year}${p.month.padStart(2, "0")}${p.day.padStart(2, "0")}`;
      const z = new Date(Date.UTC(+p.year, p.month - 1, +p.day + 1)).toISOString().slice(0, 10).replace(/-/g, "");
      return { a, z, day: true };
    }
    return { a: stamp(e.s), z: stamp(e.e || new Date(e.s.getTime() + 3600e3)), day: false };
  }
  const name = e => `[${A.short(e.game)}] ${A.title(e)}${e.predicted && e.type !== "launch" ? " (예측)" : ""}`;
  function memo(e) { const o = out(e); return [e.version_name, state(e)[1], o && o[0]].filter(Boolean).join("\n"); }
  function google(e) {
    const { a, z } = span(e);
    return "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text: name(e), dates: `${a}/${z}`, details: memo(e) });
  }
  function ics(e) {
    const { a, z, day } = span(e), v = day ? ";VALUE=DATE" : "";
    const t = s => s.replace(/[\\;,]/g, "\\$&").replace(/\n/g, "\\n");
    // 한 줄은 75바이트까지. 한글은 3바이트라 24자씩 접는다.
    const fold = l => l.match(/.{1,24}/gu).join("\r\n ");
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//game-schedule//KO", "BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${stamp(new Date())}`,
      `DTSTART${v}:${a}`, `DTEND${v}:${z}`, `SUMMARY:${t(name(e))}`, `DESCRIPTION:${t(memo(e))}`, "END:VEVENT", "END:VCALENDAR", ""].map(l => l && fold(l)).join("\r\n");
  }
  function save(e) {
    const u = URL.createObjectURL(new Blob([ics(e)], { type: "text/calendar;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: u, download: `${name(e).replace(/[\\/:*?"<>|]/g, " ").trim()}.ics` });
    a.click(); setTimeout(() => URL.revokeObjectURL(u), 10000);
  }

  // ---------- 열고 닫기 ----------
  const hash = () => (location.hash.match(/^#d=(.+)$/) || [])[1];
  function show(id) {
    const e = byId(id);
    if (!e) return false;
    if (!ids.includes(id)) ids = [id];
    dlg.innerHTML = body(e);
    dlg.dataset.id = id;
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    return true;
  }
  function hide() { if (dlg.open) dlg.close(); }
  // 창 안에서 다른 일정으로 넘어가도 기록은 하나. 뒤로 가기 한 번이면 닫힌다.
  function go(id, group) {
    if (group) ids = group;
    if (!byId(id)) return;
    const url = `#d=${encodeURIComponent(id)}`;
    if (dlg.open) history.replaceState(history.state, "", url); else history.pushState({ sheet: true }, "", url);
    show(id);
  }
  function close() {
    if (history.state && history.state.sheet) { history.back(); return; }
    history.replaceState(null, "", location.pathname + location.search);
    hide();
  }
  function sync() { const h = hash(); if (!h || !show(decodeURIComponent(h))) hide(); }

  addEventListener("popstate", sync);
  document.addEventListener("data", sync);
  document.addEventListener("click", ev => {
    if (ev.defaultPrevented || ev.button || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
    const el = ev.target.closest && ev.target.closest("[data-e]");
    if (!el) return;
    const group = el.dataset.e.split(" ").map(u => key({ uid: u }));
    if (!byId(group[0])) return;                      // 모르는 일정이면 원래 주소로 간다
    ev.preventDefault();
    go(group[0], group);
  });
  dlg.addEventListener("click", ev => {
    if (ev.target === dlg || ev.target.closest("[data-close]")) { close(); return; }
    const tab = ev.target.closest("[data-tab]");
    if (tab) { go(tab.dataset.tab); dlg.querySelector("[data-close]").focus(); return; }
    if (ev.target.closest("[data-ics]")) save(byId(dlg.dataset.id));
  });
  dlg.addEventListener("cancel", ev => { ev.preventDefault(); close(); });   // Esc

  window.Sheet = { body, ics, google, state, basis, go, close, key };
})();
