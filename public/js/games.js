// =====================================================================
//  QUERENCIA · Motor de juegos
//  Cada juego trabaja con un "estado" compartido. En modo 1 celular el
//  estado vive en el dispositivo; en modo 2 celulares se sincroniza por
//  el servidor (parches por ruta, sin pisar las respuestas del otro).
// =====================================================================
import * as C from './content.js';
import { $, $$, esc, shuffle, pick, sfx, vibrate, toast, modal, confirmBox, confetti, floatText, optBtn, ring, animateRings, countUp } from './ui.js';
import { S, reward, track, save, ownedPackCards } from './store.js';

export function applyPatch(st, patch) {
  if ('$' in patch) return structuredClone(patch.$);
  st = structuredClone(st || {});
  for (const [k, v] of Object.entries(patch)) {
    const path = k.split('.'); let o = st;
    for (let i = 0; i < path.length - 1; i++) o = (o[path[i]] ??= {});
    o[path[path.length - 1]] = v;
  }
  return st;
}

const fill = (t, players, i) => t.replaceAll('{p}', `<b class="t-gold">${esc(players[1 - i].name)}</b>`).replaceAll('{y}', esc(players[i].name));
const nm = (ctx, i) => esc(ctx.players[i].name);
const lvlCls = (l) => 'card-' + l;
const genderOk = (t, g) => !(t.startsWith('H|') && g !== 'h') && !(t.startsWith('M|') && g !== 'm');
const strip = (t) => t.replace(/^[HM]\|/, '');

// Pool sin repetir: guarda índices usados en el estado
function drawFrom(list, used = []) {
  let free = list.map((_, i) => i).filter(i => !used.includes(i));
  if (!free.length) { used = []; free = list.map((_, i) => i); }
  const i = pick(free);
  return { i, used: [...used, i] };
}

// ------------------------------------------------------------- Vistas comunes
function scoreboard(ctx, scores, turn, labels) {
  return `<div class="scoreboard">${[0, 1].map(i => `<div class="pl ${turn === i ? 'turn' : ''}">
    <span>${ctx.players[i].gender === 'm' ? '👩' : '👨'} ${nm(ctx, i)}</span><b class="${turn === i ? 't-gold' : ''}">${labels ? labels[i] : scores[i]}</b></div>`).join('')}</div>`;
}
const dots = (n, max) => `<div class="progress-dots">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>`;

function cardHTML(ctx, { id, kind, text, big = '', foot = '', cls = '' }) {
  const isNew = ctx._lastCard !== id;
  ctx._lastCard = id;
  if (isNew) { sfx.flip(); setTimeout(() => $('.card3d', ctx.body)?.classList.add('flip'), 60); }
  return `<div class="card-wrap"><div class="card3d ${isNew ? '' : 'flip'} ${cls}">
    <div class="face back"><div class="mono t-gold">Q</div></div>
    <div class="face front"><div class="kind t-gold">${kind}</div>${big ? `<div class="big">${big}</div>` : ''}<div class="txt">${text}</div>${foot ? `<div class="foot">${foot}</div>` : ''}</div>
  </div></div>`;
}
const wildBtn = () => `<button class="btn btn-ghost btn-sm" data-act="wild" title="Comodín">🃏 ${S.user.wild}</button>`;
function useWild() {
  if (S.user.wild <= 0) { toast('No te quedan comodines. Cómpralos en Premios 🃏', '🃏'); return false; }
  S.user.wild--; save(); toast('Comodín usado: carta nueva sin penalización', '🃏'); return true;
}
const forfeit = (l) => ({ s: 'Penalización: dale un beso a tu pareja 💋', m: 'Penalización: un sorbo 🍷 o un accesorio fuera', x: 'Penalización: ¡fuera una prenda! 👙' }[l]);

function cardDone(ctx, e, xp = 5) {
  track('cards'); reward(xp, 2);
  if (e) floatText(`+${xp} XP`, e.clientX - 20, e.clientY - 30);
  vibrate(20);
}

// =====================================================================
//  JUEGOS
// =====================================================================
export const GAMES = [];
const G = (g) => GAMES.push(g);

// ------------------------------------------------------------- 1. Verdad o Reto
G({
  id: 'vr', name: 'Verdad o Reto', icon: '🎭', color: '#d2122e', online: true, cat: 'cartas',
  how: ['Por turnos, cada uno elige <b>Verdad</b> o <b>Reto</b>.', 'Las cartas se adaptan a tu género y al nivel elegido.', 'Verdad cumplida = 1 punto · Reto cumplido = 2 puntos.', 'Si pasas, recibes una penalización. Con un <b>comodín 🃏</b> cambias de carta sin castigo.', 'Gana quien tenga más puntos tras 12 cartas.'],
  init: () => ({ turn: 0, round: 0, max: 12, scores: [0, 0], phase: 'choose', card: null, uT: [], uD: [] }),
  render(ctx, st, el) {
    const p = st.turn;
    let h = scoreboard(ctx, st.scores, p) + dots(st.round, st.max);
    if (st.phase === 'choose') {
      h += `<div class="turn-label">Turno de <b>${nm(ctx, p)}</b> · ¿qué eliges?</div>
      <div class="opts two">${optBtn(['🗣️', 'Verdad'], 'v')}${optBtn(['🔥', 'Reto'], 'r')}</div>`;
    } else {
      const c = st.card;
      h += cardHTML(ctx, { id: c.id, kind: c.k === 'v' ? 'Verdad' : 'Reto', text: fill(c.t, ctx.players, p), cls: lvlCls(ctx.level), foot: `${nm(ctx, p)} · ${c.k === 'v' ? '1 punto' : '2 puntos'}` });
      h += `<div class="actions"><button class="btn btn-ghost" data-act="pass">✖ Paso</button>${wildBtn()}<button class="btn btn-gold" data-act="done">✔ ¡Cumplido!</button></div>`;
    }
    el.innerHTML = h;
    const draw = (k) => {
      const g = ctx.players[p].gender;
      const base = k === 'v' ? C.TRUTHS[ctx.level] : [...C.DARES[ctx.level], ...ownedPackCards(ctx.level)];
      const list = base.filter(t => genderOk(t, g));
      const key = k === 'v' ? 'uT' : 'uD';
      const d = drawFrom(list, st[key]);
      ctx.update({ phase: 'card', card: { id: Date.now(), k, t: strip(list[d.i]) }, [key]: d.used });
    };
    $$('.opt', el).forEach(b => b.onclick = () => draw(b.dataset.i));
    const next = (scores) => {
      const round = st.round + 1;
      if (round >= st.max) return ctx.end({ winner: scores[0] === scores[1] ? null : scores[0] > scores[1] ? 0 : 1, lines: [`Puntaje final: ${scores[0]} – ${scores[1]}`], penalty: true });
      ctx.update({ phase: 'choose', turn: 1 - p, round, scores });
    };
    $('[data-act=done]', el) && ($('[data-act=done]', el).onclick = (e) => { cardDone(ctx, e); sfx.ok(); const s = [...st.scores]; s[p] += st.card.k === 'v' ? 1 : 2; next(s); });
    $('[data-act=pass]', el) && ($('[data-act=pass]', el).onclick = () => { sfx.bad(); toast(forfeit(ctx.level), '😈', 3200); next(st.scores); });
    $('[data-act=wild]', el) && ($('[data-act=wild]', el).onclick = () => { if (useWild()) draw(st.card.k); });
  },
});

// ------------------------------------------------------------- 2. Baraja Él & Ella
G({
  id: 'deck', name: 'Baraja Él & Ella', icon: '🃏', color: '#d4af37', online: true, cat: 'cartas',
  how: ['Hay dos barajas: <b>Para Él</b> y <b>Para Ella</b>. Cada uno roba de la suya.', 'Las cartas están escritas para que las cumplas con tu pareja.', 'Cumple la carta para sumar 1 punto. Si pasas, recibes penalización.', 'Usa un comodín 🃏 para cambiar la carta.', '10 cartas en total: gana quien más cumpla.'],
  init: () => ({ turn: 0, round: 0, max: 10, scores: [0, 0], card: null, uH: [], uM: [] }),
  render(ctx, st, el) {
    const p = st.turn, g = ctx.players[p].gender;
    let h = scoreboard(ctx, st.scores, p) + dots(st.round, st.max);
    if (!st.card) {
      h += `<div class="turn-label">Turno de <b>${nm(ctx, p)}</b></div>
      <div class="card-wrap" style="max-width:280px"><div class="card3d" data-act="draw" style="cursor:pointer"><div class="face back"><div class="col center" style="z-index:1"><div class="mono t-gold">${g === 'm' ? '♀' : '♂'}</div><div class="t-silver small" style="letter-spacing:.2em">PARA ${g === 'm' ? 'ELLA' : 'ÉL'}</div><div class="muted small">Toca para robar</div></div></div></div></div>`;
    } else {
      h += cardHTML(ctx, { id: st.card.id, kind: g === 'm' ? 'Para Ella' : 'Para Él', big: g === 'm' ? '💃' : '🕺', text: fill(st.card.t, ctx.players, p), cls: lvlCls(ctx.level) });
      h += `<div class="actions"><button class="btn btn-ghost" data-act="pass">✖ Paso</button>${wildBtn()}<button class="btn btn-gold" data-act="done">✔ ¡Hecho!</button></div>`;
    }
    el.innerHTML = h;
    const draw = () => {
      const list = (g === 'm' ? C.DECK_HER : C.DECK_HIM)[ctx.level];
      const key = g === 'm' ? 'uM' : 'uH';
      const d = drawFrom(list, st[key]);
      ctx.update({ card: { id: Date.now(), t: list[d.i] }, [key]: d.used });
    };
    $('[data-act=draw]', el) && ($('[data-act=draw]', el).onclick = draw);
    const next = (scores) => {
      const round = st.round + 1;
      if (round >= st.max) return ctx.end({ winner: scores[0] === scores[1] ? null : scores[0] > scores[1] ? 0 : 1, lines: [`Cartas cumplidas: ${scores[0]} – ${scores[1]}`], penalty: true });
      ctx.update({ card: null, turn: 1 - p, round, scores });
    };
    $('[data-act=done]', el) && ($('[data-act=done]', el).onclick = (e) => { cardDone(ctx, e); sfx.ok(); const s = [...st.scores]; s[p]++; next(s); });
    $('[data-act=pass]', el) && ($('[data-act=pass]', el).onclick = () => { sfx.bad(); toast(forfeit(ctx.level), '😈', 3200); next(st.scores); });
    $('[data-act=wild]', el) && ($('[data-act=wild]', el).onclick = () => { if (useWild()) draw(); });
  },
});

// ------------------------------------------------------------- 3. Yo Nunca
G({
  id: 'never', name: 'Yo Nunca Nunca', icon: '🍷', color: '#8e0a1d', online: true, cat: 'cartas',
  how: ['Lean la frase en voz alta, por turnos.', 'Quien <b>sí lo haya hecho</b> marca su botón y bebe un sorbo 🍷 (o cumple la penalización del nivel).', 'Después, ¡cuenten la historia! Esa es la mejor parte.', 'Al final verán quién es el/la más travieso/a.'],
  init: (ctx) => ({ i: 0, max: 15, deck: shuffle(C.NEVER[ctx.level]).slice(0, 15), conf: [0, 0], marks: [false, false] }),
  render(ctx, st, el) {
    const reader = st.i % 2;
    let h = scoreboard(ctx, st.conf, reader, st.conf.map(c => c + ' 🍷')) + dots(st.i, st.max);
    h += cardHTML(ctx, { id: 'n' + st.i, kind: 'Yo nunca nunca', big: '🍷', text: esc(st.deck[st.i]), cls: lvlCls(ctx.level), foot: `Lee: ${nm(ctx, reader)}` });
    h += `<div class="grid2">${[0, 1].map(i => `<button class="btn ${st.marks[i] ? 'btn-red' : 'btn-ghost'}" data-m="${i}">${st.marks[i] ? '🍷 ' : ''}${nm(ctx, i)} sí lo hizo</button>`).join('')}</div>
      <div class="sp"></div><button class="btn btn-gold block" data-act="next">Siguiente ➜</button>
      <p class="muted small center">${{ s: 'Si lo hiciste: un sorbo o cuenta la historia.', m: 'Si lo hiciste: un sorbo y la historia completa.', x: 'Si lo hiciste: un sorbo o fuera una prenda 🔥' }[ctx.level]}</p>`;
    el.innerHTML = h;
    $$('[data-m]', el).forEach(b => b.onclick = () => { const m = [...st.marks]; m[b.dataset.m] = !m[b.dataset.m]; ctx.update({ marks: m }); });
    $('[data-act=next]', el).onclick = (e) => {
      const conf = st.conf.map((c, i) => c + (st.marks[i] ? 1 : 0));
      track('questions'); cardDone(ctx, e, 3);
      if (st.i + 1 >= st.max) {
        const w = conf[0] === conf[1] ? null : conf[0] > conf[1] ? 0 : 1;
        return ctx.end({ winner: w, title: w === null ? '¡Igual de traviesos! 😈' : `${nm(ctx, w)} es el/la más travieso/a 😈`, lines: [`Confesiones: ${conf[0]} – ${conf[1]}`] });
      }
      ctx.update({ i: st.i + 1, conf, marks: [false, false] });
    };
  },
});

// ------------------------------------------------------------- 4. ¿Quién es más probable?
G({
  id: 'likely', name: '¿Quién es más probable?', icon: '👉', color: '#c9ced6', online: true, cat: 'cartas',
  how: ['Lean la pregunta y cuenten <b>3, 2, 1</b>.', 'A la vez, señalen a quien crean que es más probable.', 'En 2 celulares, cada uno vota en el suyo y se revela al mismo tiempo.', 'Si coinciden, ¡suman puntos de conexión! 💞'],
  init: (ctx) => ({ i: 0, max: 12, deck: shuffle(C.LIKELY[ctx.level]).slice(0, 12), votes: {}, tally: [0, 0], match: 0, reveal: false }),
  render(ctx, st, el) {
    let h = scoreboard(ctx, st.tally, null) + dots(st.i, st.max);
    h += cardHTML(ctx, { id: 'l' + st.i, kind: 'Quién es más probable', big: '👉', text: esc(st.deck[st.i]), cls: lvlCls(ctx.level) });
    const both = st.votes[0] !== undefined && st.votes[1] !== undefined;
    if (!st.reveal) {
      if (ctx.online) {
        const mine = st.votes[ctx.seat];
        h += mine !== undefined ? `<div class="center muted"><span class="waiting"></span><p>Esperando el voto de ${nm(ctx, 1 - ctx.seat)}…</p></div>`
          : `<div class="turn-label">Tu voto (secreto)</div><div class="grid2">${[0, 1].map(i => `<button class="btn btn-ghost" data-v="${i}">${nm(ctx, i)}</button>`).join('')}</div>`;
      } else {
        h += `<div class="turn-label">3, 2, 1… ¡señalen! ¿A quién señalaron?</div>
        <div class="grid2">${[0, 1].map(i => `<button class="btn btn-ghost" data-v="${i}">Ambos a ${nm(ctx, i)}</button>`).join('')}</div>
        <div class="sp"></div><button class="btn btn-ghost block" data-v="x">No coincidimos 🤷</button>`;
      }
    } else {
      const m = st.votes[0] === st.votes[1];
      h += `<div class="panel center ${m ? 'gold-edge' : 'red-edge'}"><div style="font-size:2rem">${m ? '💞' : '⚡'}</div><b>${m ? '¡Coincidieron!' : 'No coincidieron'}</b>
        <p class="muted small">${[0, 1].map(i => `${nm(ctx, i)} votó por ${nm(ctx, st.votes[i])}`).join(' · ')}</p></div>
        <div class="sp"></div><button class="btn btn-gold block" data-act="next">Siguiente ➜</button>`;
    }
    el.innerHTML = h;
    $$('[data-v]', el).forEach(b => b.onclick = () => {
      const v = b.dataset.v;
      if (ctx.online) {
        const patch = { [`votes.${ctx.seat}`]: +v };
        if (st.votes[1 - ctx.seat] !== undefined) patch.reveal = true;
        return ctx.update(patch);
      }
      ctx.update(v === 'x' ? { votes: { 0: 0, 1: 1 }, reveal: true } : { votes: { 0: +v, 1: +v }, reveal: true });
    });
    if (ctx.online && both && !st.reveal) ctx.update({ reveal: true });
    $('[data-act=next]', el) && ($('[data-act=next]', el).onclick = (e) => {
      const t = [...st.tally]; t[st.votes[0]]++; if (st.votes[1] !== st.votes[0]) t[st.votes[1]]++;
      const match = st.match + (st.votes[0] === st.votes[1] ? 1 : 0);
      track('questions'); cardDone(ctx, e, 4);
      if (st.i + 1 >= st.max) return ctx.end({ winner: null, title: `Conexión: ${Math.round(match / st.max * 100)}% 💞`, lines: [`Coincidieron en ${match} de ${st.max} preguntas.`, `${nm(ctx, 0)}: ${t[0]} votos · ${nm(ctx, 1)}: ${t[1]} votos`] });
      ctx.update({ i: st.i + 1, votes: {}, reveal: false, tally: t, match });
    });
  },
});

// ------------------------------------------------------------- Motor de cuestionarios a dos (Esto o Aquello, Conóceme, Compatibilidad)
function duoQuiz(def) {
  return {
    ...def, online: true,
    init: (ctx) => ({ qs: def.pick(ctx), subject: 0, ans: { 0: [], 1: [] }, stage: 'pass', phase: 0, done: { 0: false, 1: false } }),
    render(ctx, st, el) {
      const phases = def.phases ? def.phases(st) : [{ seat: 0, mode: 'self' }, { seat: 1, mode: 'self' }];
      if (st.done[0] && st.done[1]) { el.innerHTML = def.result(ctx, st); animateRings(el); bindResult(ctx, st, el); return; }
      let seat, ph;
      if (ctx.online) { seat = ctx.seat; ph = phases.find(p => p.seat === seat); if (st.done[seat]) { el.innerHTML = `<div class="pass"><div class="big">⏳</div><h3>¡Listo!</h3><p class="muted">Esperando a que ${nm(ctx, 1 - seat)} termine…</p><span class="waiting"></span></div>`; return; } }
      else { ph = phases[st.phase]; seat = ph.seat; }
      const mine = st.ans[seat] || [];
      if (!ctx.online && st.stage === 'pass') {
        el.innerHTML = `<div class="pass"><div class="big">${ctx.players[seat].gender === 'm' ? '👩' : '👨'}</div><h2 class="brand">Turno de ${nm(ctx, seat)}</h2>
          <p class="muted">${st.phase === 0 ? 'Responde con sinceridad.' : `Pásale el celular a ${nm(ctx, seat)}.`} Que ${nm(ctx, 1 - seat)} no mire 👀</p>
          ${ph.mode === 'guess' ? `<p class="t-gold">Adivina lo que respondió ${nm(ctx, 1 - seat)}</p>` : ''}
          <div class="sp"></div><button class="btn btn-gold block" data-act="go">Soy ${nm(ctx, seat)}, empezar</button></div>`;
        $('[data-act=go]', el).onclick = () => ctx.update({ stage: 'answer' });
        return;
      }
      const qi = mine.length, q = st.qs[qi];
      el.innerHTML = `${dots(qi, st.qs.length)}<div class="turn-label">${nm(ctx, seat)} · ${qi + 1}/${st.qs.length}</div>
        <h2 class="center brand" style="font-size:1.6rem;margin:6px 0 18px">${def.qText(q, ph, ctx, st)}</h2>
        <div class="opts ${q.o.length === 2 ? 'two' : ''}">${q.o.map((o, i) => optBtn(o, i)).join('')}</div>`;
      $$('.opt', el).forEach(b => b.onclick = () => {
        b.classList.add('sel'); sfx.ok(); track('questions');
        const arr = [...mine, +b.dataset.i];
        const fin = arr.length >= st.qs.length;
        setTimeout(() => {
          if (ctx.online) ctx.update({ [`ans.${seat}`]: arr, ...(fin ? { [`done.${seat}`]: true } : {}) });
          else if (fin) { const last = st.phase + 1 >= phases.length; ctx.update({ [`ans.${seat}`]: arr, [`done.${seat}`]: true, phase: last ? st.phase : st.phase + 1, stage: 'pass' }); }
          else ctx.update({ [`ans.${seat}`]: arr });
        }, 220);
      });
    },
  };
  function bindResult(ctx, st, el) {
    if (!ctx._quizRewarded) { ctx._quizRewarded = true; def.onResult && def.onResult(ctx, st); }
    $('[data-act=finish]', el) && ($('[data-act=finish]', el).onclick = () => ctx.end({ winner: null, title: def.endTitle || '¡Completado!', lines: [], quiet: true }));
    $('[data-act=swap]', el) && ($('[data-act=swap]', el).onclick = () => { ctx._quizRewarded = false; ctx.update({ $: { qs: def.pick(ctx), subject: 1 - st.subject, ans: { 0: [], 1: [] }, stage: 'pass', phase: 0, done: { 0: false, 1: false } } }); });
  }
}

// ------------------------------------------------------------- 5. Esto o Aquello
G(duoQuiz({
  id: 'tt', name: 'Esto o Aquello', icon: '⚖️', color: '#d4af37', cat: 'conocerse',
  how: ['Cada uno elige entre dos opciones, sin ver lo que eligió el otro.', 'En un celular: primero responde uno y luego se pasa el celular.', 'En 2 celulares: responden a la vez.', 'Al final verán su porcentaje de coincidencia. 💞'],
  pick: (ctx) => {
    const L = ctx.level, s = C.THIS_THAT;
    return (L === 's' ? shuffle(s.s).slice(0, 10) : L === 'm' ? [...shuffle(s.m).slice(0, 6), ...shuffle(s.s).slice(0, 4)] : [...shuffle(s.x).slice(0, 8), ...shuffle(s.m).slice(0, 2)]).map(o => ({ q: '¿Esto o aquello?', o }));
  },
  qText: () => '¿Esto o aquello?',
  result(ctx, st) {
    const n = st.qs.length, same = st.qs.filter((_, i) => st.ans[0][i] === st.ans[1][i]).length, pct = Math.round(same / n * 100);
    return `<div class="center"><div class="gauge">${ring(pct / 100, 210, 14, 'gt')}<div class="val"><div><b class="t-gold">${pct}%</b><div class="muted small">coincidencia</div></div></div></div>
      <h2 class="brand">${pct >= 80 ? 'Mentes gemelas 💫' : pct >= 60 ? 'Muy conectados 💞' : pct >= 40 ? 'Se complementan ✨' : 'Polos opuestos 🧲'}</h2></div>
      <div class="sp"></div><div class="list">${st.qs.map((q, i) => { const a = st.ans[0][i], b = st.ans[1][i]; return `<div class="item ${a === b ? 'done' : ''}"><div class="ic">${a === b ? '💞' : '⚡'}</div><div class="body"><b>${q.o[0][0]} ${esc(q.o[0][1])} · ${q.o[1][0]} ${esc(q.o[1][1])}</b><span>${nm(ctx, 0)}: ${q.o[a][0]} · ${nm(ctx, 1)}: ${q.o[b][0]}</span></div></div>`; }).join('')}</div>
      <div class="sp"></div><button class="btn btn-gold block" data-act="finish">Terminar y cobrar premio</button>`;
  },
}));

// ------------------------------------------------------------- 6. ¿Cuánto me conoces?
G(duoQuiz({
  id: 'know', name: '¿Cuánto me conoces?', icon: '🧠', color: '#c9ced6', cat: 'conocerse', levels: false,
  how: ['Uno responde 10 preguntas <b>sobre sí mismo/a</b>.', 'El otro intenta <b>adivinar</b> qué respondió.', 'Cada acierto suma. ¡Descubran quién conoce mejor a quién!', 'Luego pueden cambiar los roles.'],
  pick: () => shuffle(C.KNOW).slice(0, 10),
  phases: (st) => [{ seat: st.subject, mode: 'self' }, { seat: 1 - st.subject, mode: 'guess' }],
  qText: (q, ph, ctx, st) => ph.mode === 'guess' ? `<span class="muted small" style="display:block;font-family:var(--font)">¿Qué respondió ${nm(ctx, st.subject)}?</span>${esc(q.q)}` : esc(q.q),
  result(ctx, st) {
    const s = st.subject, g = 1 - s, n = st.qs.length;
    const ok = st.qs.filter((_, i) => st.ans[s][i] === st.ans[g][i]).length, pct = Math.round(ok / n * 100);
    return `<div class="center"><div class="gauge">${ring(pct / 100, 210, 14, 'gk')}<div class="val"><div><b class="t-gold">${ok}/${n}</b><div class="muted small">aciertos</div></div></div></div>
      <h2 class="brand">${nm(ctx, g)} ${pct >= 80 ? 'te conoce de memoria 🏆' : pct >= 50 ? 'te conoce bastante bien 💞' : 'tiene mucho por descubrir 🔍'}</h2></div>
      <div class="sp"></div><div class="list">${st.qs.map((q, i) => { const a = st.ans[s][i], b = st.ans[g][i]; return `<div class="item ${a === b ? 'done' : ''}"><div class="ic">${q.o[a][0]}</div><div class="body"><b>${esc(q.q)}</b><span>Real: ${esc(q.o[a][1])}${a === b ? ' ✔' : ` · Dijo: ${esc(q.o[b][1])}`}</span></div></div>`; }).join('')}</div>
      <div class="sp"></div><div class="actions"><button class="btn btn-ghost" data-act="swap">🔄 Al revés</button><button class="btn btn-gold" data-act="finish">Terminar</button></div>`;
  },
}));

// ------------------------------------------------------------- 7. Preguntas profundas
G({
  id: 'deep', name: 'Preguntas para Conocerse', icon: '💬', color: '#9aa3ae', online: true, cat: 'conocerse',
  how: ['Elijan una categoría: Nosotros, Sueños, Infancia, Valores, Divertidas, Íntimas o Pasión (+18).', 'Por turnos, uno pregunta y el otro responde con total sinceridad.', 'No hay respuestas incorrectas: escucha sin juzgar.', 'Cada pregunta respondida suma XP.'],
  init: () => ({ cat: null, i: 0, deck: [], turn: 0, count: 0 }),
  render(ctx, st, el) {
    const allowed = { s: ['s'], m: ['s', 'm'], x: ['s', 'm', 'x'] }[ctx.level];
    if (!st.cat) {
      el.innerHTML = `<div class="turn-label">Elijan una categoría</div><div class="opts">${Object.entries(C.DEEP).filter(([, c]) => allowed.includes(c.level)).map(([k, c]) => optBtn([c.icon, c.name], k)).join('')}</div>`;
      $$('.opt', el).forEach(b => b.onclick = () => ctx.update({ cat: b.dataset.i, deck: shuffle(C.DEEP[b.dataset.i].q), i: 0 }));
      return;
    }
    const c = C.DEEP[st.cat], q = st.deck[st.i % st.deck.length];
    el.innerHTML = `${dots(st.count % 10, 10)}<div class="turn-label"><b>${nm(ctx, 1 - st.turn)}</b> pregunta · responde <b>${nm(ctx, st.turn)}</b></div>
      ${cardHTML(ctx, { id: st.cat + st.i, kind: c.name, big: c.icon, text: esc(q), cls: lvlCls(c.level) })}
      <div class="actions"><button class="btn btn-ghost" data-act="cat">Categoría</button><button class="btn btn-gold" data-act="next">Respondida ➜</button></div>`;
    $('[data-act=cat]', el).onclick = () => ctx.update({ cat: null });
    $('[data-act=next]', el).onclick = (e) => {
      track('questions'); cardDone(ctx, e, 4);
      const count = st.count + 1;
      if (count >= 10) return ctx.end({ winner: null, title: '10 preguntas: ¡más cerca que nunca! 💞', lines: ['Hoy se conocieron un poquito más.'] });
      ctx.update({ i: st.i + 1, turn: 1 - st.turn, count });
    };
  },
});

// ------------------------------------------------------------- 8. Trivia del amor
G({
  id: 'trivia', name: 'Trivia del Amor', icon: '❓', color: '#d4af37', online: true, cat: 'competir', levels: false,
  how: ['10 preguntas de cultura romántica y preguntas frecuentes de pareja.', 'Por turnos, cada uno responde la suya.', 'Respuesta correcta = 1 punto. ¡Aprenderán datos curiosos!', 'Quien pierda cumple un castigo del nivel elegido.'],
  init: () => ({ qs: shuffle(C.TRIVIA.map((_, i) => i)).slice(0, 10), i: 0, turn: 0, scores: [0, 0], pickd: null }),
  render(ctx, st, el) {
    const q = C.TRIVIA[st.qs[st.i]], p = st.turn;
    let h = scoreboard(ctx, st.scores, p) + dots(st.i, st.qs.length) + `<div class="turn-label">Responde <b>${nm(ctx, p)}</b></div>
      <h2 class="center brand" style="font-size:1.5rem;margin:6px 0 18px">${esc(q.q)}</h2>
      <div class="opts list">${q.o.map((o, i) => `<button class="opt ${st.pickd !== null ? (i === q.a ? 'ok' : i === st.pickd ? 'bad' : '') : ''}" data-i="${i}"><span class="img">${'ABCD'[i]}</span><span class="lb">${esc(o)}</span></button>`).join('')}</div>`;
    if (st.pickd !== null) h += `<div class="sp"></div><div class="panel small">💡 ${esc(q.f)}</div><div class="sp"></div><button class="btn btn-gold block" data-act="next">Siguiente ➜</button>`;
    el.innerHTML = h;
    if (st.pickd === null) $$('.opt', el).forEach(b => b.onclick = () => {
      const ok = +b.dataset.i === q.a; ok ? sfx.ok() : sfx.bad(); vibrate(ok ? 20 : [40, 40, 40]);
      const s = [...st.scores]; if (ok) s[p]++;
      track('questions');
      ctx.update({ pickd: +b.dataset.i, scores: s });
    });
    $('[data-act=next]', el) && ($('[data-act=next]', el).onclick = () => {
      if (st.i + 1 >= st.qs.length) return ctx.end({ winner: st.scores[0] === st.scores[1] ? null : st.scores[0] > st.scores[1] ? 0 : 1, lines: [`Aciertos: ${st.scores[0]} – ${st.scores[1]}`], penalty: true, competitive: true });
      ctx.update({ i: st.i + 1, turn: 1 - p, pickd: null });
    });
  },
});

// ------------------------------------------------------------- 9. Ruleta del Deseo
G({
  id: 'wheel', name: 'Ruleta del Deseo', icon: '🎡', color: '#d2122e', online: true, cat: 'azar',
  how: ['Por turnos, giren la ruleta.', 'Quien gira le hace a su pareja lo que salga en la ruleta.', 'Los premios cambian según el nivel: Suave, Medio o +18.', '10 giros por partida. ¡Que la suerte decida!'],
  init: () => ({ angle: 0, spin: 0, turn: 0, who: 0, n: 0, max: 10 }),
  render(ctx, st, el) {
    const segs = C.WHEEL[ctx.level], N = segs.length, step = 360 / N;
    const colors = ['#1d1a22', '#3a0b15', '#26222c', '#5c1220'];
    const grad = segs.map((_, i) => `${colors[i % 4]} ${i * step}deg ${(i + 1) * step}deg`).join(',');
    const prev = ctx._wheelAngle ?? st.angle, isNew = ctx._spin !== st.spin && st.spin > 0;
    const idx = Math.floor(((360 - (st.angle % 360)) % 360) / step);
    el.innerHTML = `<div class="turn-label">${st.n >= st.max ? '¡Último giro hecho!' : `Gira <b>${nm(ctx, st.turn)}</b>`} · ${st.n}/${st.max}</div>
      <div class="wheel-wrap"><div class="wheel-pin"></div>
        <div class="wheel" style="background:conic-gradient(${grad});transform:rotate(${prev}deg)">
          ${segs.map((s, i) => `<div style="position:absolute;left:50%;top:50%;width:42%;transform-origin:0 50%;transform:rotate(${i * step + step / 2 - 90}deg);text-align:right;padding-right:14px;font-size:.72rem;font-weight:600;color:${i % 2 ? '#f6dc85' : '#e9ecef'};margin-top:-.5em">${esc(s)}</div>`).join('')}
        </div><div class="wheel-hub">💋</div></div>
      <div id="wres" class="center" style="min-height:96px">${st.spin && !isNew ? resHTML() : ''}</div>
      <button class="btn btn-gold block" data-act="spin">🎡 Girar</button>`;
    function resHTML() { return `<div class="panel gold-edge"><div class="muted small">${nm(ctx, st.who)} a ${esc(ctx.players[1 - st.who].name)}:</div><h2 class="brand t-gold" style="font-size:1.6rem">${esc(segs[idx])}</h2></div>`; }
    const w = $('.wheel', el);
    requestAnimationFrame(() => requestAnimationFrame(() => { w.style.transform = `rotate(${st.angle}deg)`; }));
    if (!isNew) w.style.transition = 'none';
    ctx._wheelAngle = st.angle;
    if (isNew) { ctx._spin = st.spin; sfx.flip(); const t = setInterval(() => sfx.tick(), 120); setTimeout(() => { clearInterval(t); const r = $('#wres', el); if (r) { r.innerHTML = resHTML(); sfx.win(); confetti(innerWidth / 2, innerHeight / 2, 40); } }, 4300); }
    else ctx._spin = st.spin;
    $('[data-act=spin]', el).onclick = (e) => {
      if (st.n >= st.max) return ctx.end({ winner: null, title: '¡La ruleta ha hablado! 🎡', lines: [`${st.max} giros de pura pasión.`] });
      track('spins'); cardDone(ctx, e, 4);
      ctx.update({ angle: st.angle + 1440 + Math.floor(Math.random() * 360), spin: st.spin + 1, who: st.turn, turn: 1 - st.turn, n: st.n + 1 });
    };
  },
});

// ------------------------------------------------------------- 10. Dados del Amor
G({
  id: 'dice', name: 'Dados del Amor', icon: '🎲', color: '#d4af37', online: true, cat: 'azar',
  how: ['Lanza los 3 dados: <b>acción</b>, <b>zona</b> y <b>tiempo</b>.', 'Cumple lo que digan los dados con tu pareja.', 'Se alternan los turnos.', 'En nivel +18 los dados… se calientan 🔥'],
  init: () => ({ roll: 0, a: 0, z: 0, t: 0, turn: 0, n: 0 }),
  render(ctx, st, el) {
    const D = C.DICE[ctx.level], isNew = ctx._roll !== st.roll && st.roll > 0;
    const who = st.roll ? (st.roll % 2 === 1 ? 0 : 1) : 0;
    el.innerHTML = `<div class="turn-label">${st.roll ? `Dados de <b>${nm(ctx, who)}</b> para ${nm(ctx, 1 - who)}` : 'Lanza los dados'}</div>
      <div class="dice-row"><div class="die" id="d1">${st.roll ? esc(D.act[st.a]) : '🎲'}</div><div class="die red" id="d2">${st.roll ? esc(D.zone[st.z]) : '🎲'}</div><div class="die silver" id="d3">${st.roll ? esc(C.DICE.time[st.t]) : '⏱️'}</div></div>
      <div id="dres" class="center" style="min-height:80px">${st.roll && !isNew ? `<div class="panel gold-edge"><b class="t-gold">${esc(D.act[st.a])} ${esc(D.zone[st.z])}</b> de ${esc(ctx.players[1 - who].name)} · ${esc(C.DICE.time[st.t])}</div>` : ''}</div>
      <div class="actions"><button class="btn btn-ghost" data-act="end">Terminar</button><button class="btn btn-gold" data-act="roll">🎲 Lanzar</button></div>`;
    if (isNew) {
      ctx._roll = st.roll;
      const ds = [$('#d1', el), $('#d2', el), $('#d3', el)], src = [D.act, D.zone, C.DICE.time];
      ds.forEach(d => d.classList.add('rolling'));
      const iv = setInterval(() => { sfx.tick(); ds.forEach((d, i) => d.textContent = pick(src[i])); }, 90);
      [0, 1, 2].forEach(i => setTimeout(() => { ds[i].classList.remove('rolling'); ds[i].textContent = src[i][[st.a, st.z, st.t][i]]; vibrate(15); if (i === 2) { clearInterval(iv); sfx.ok(); const r = $('#dres', el); r && (r.innerHTML = `<div class="panel gold-edge"><b class="t-gold">${esc(D.act[st.a])} ${esc(D.zone[st.z])}</b> de ${esc(ctx.players[1 - who].name)} · ${esc(C.DICE.time[st.t])}</div>`); } }, 700 + i * 350));
    } else ctx._roll = st.roll;
    $('[data-act=roll]', el).onclick = (e) => { track('spins'); cardDone(ctx, e, 4); ctx.update({ roll: st.roll + 1, a: Math.floor(Math.random() * 6), z: Math.floor(Math.random() * 6), t: Math.floor(Math.random() * 6), n: st.n + 1 }); };
    $('[data-act=end]', el).onclick = () => ctx.end({ winner: null, title: '¡Qué buena suerte! 🎲', lines: [`${st.n} lanzamientos.`] });
  },
});

// ------------------------------------------------------------- 11. Misión Secreta
G({
  id: 'secret', name: 'Misión Secreta', icon: '🕵️', color: '#8e0a1d', online: true, cat: 'misiones',
  how: ['Cada uno recibe una <b>misión secreta</b> que el otro no puede ver.', 'Cúmplela durante el día o la cita sin que tu pareja lo note.', 'Al final, revelen: ¿la cumpliste sin ser descubierto/a?', 'Cumplida en secreto = 3 pts · Descubierta = 1 pt (y 1 pt para quien la descubrió).'],
  init: (ctx) => { const L = C.SECRET[ctx.level], m = shuffle(L); return { m: [m[0], m[1]], stage: ctx.online ? 'active' : 'reveal', who: 0, res: {} }; },
  render(ctx, st, el) {
    if (st.stage === 'reveal') {
      const w = st.who;
      el.innerHTML = `<div class="pass"><div class="big">🕵️</div><h2 class="brand">${nm(ctx, w)}, toma el celular</h2><p class="muted">Que ${nm(ctx, 1 - w)} no mire. Toca la carta para ver tu misión.</p></div>
        <div id="mc"></div><button class="btn btn-gold block" data-act="seen" style="display:none">Memorizada, ocultar ➜</button>`;
      el.querySelector('.pass').onclick = () => { $('#mc', el).innerHTML = cardHTML(ctx, { id: 'm' + w, kind: 'Misión secreta', big: '🎯', text: fill(st.m[w], ctx.players, w), cls: lvlCls(ctx.level) }); $('[data-act=seen]', el).style.display = ''; el.querySelector('.pass').style.display = 'none'; };
      $('[data-act=seen]', el).onclick = () => ctx.update(w === 0 ? { who: 1 } : { stage: 'active' });
      return;
    }
    if (st.stage === 'active') {
      const mine = ctx.online ? `<details class="panel"><summary>👁️ Ver mi misión</summary><p>${fill(st.m[ctx.seat], ctx.players, ctx.seat)}</p></details>` : '';
      el.innerHTML = `<div class="pass"><div class="big">🎯</div><h2 class="brand">Misiones en curso</h2><p class="muted">Cumplan su misión sin que el otro lo note. Cuando terminen la cita o el día, vuelvan aquí para revelar.</p></div>${mine}<div class="sp"></div><button class="btn btn-gold block" data-act="go">🔓 Revelar resultados</button>`;
      $('[data-act=go]', el).onclick = () => ctx.update({ stage: 'result' });
      return;
    }
    const opts = [['🥷', 'La cumplí en secreto', 's'], ['👀', 'La cumplí, pero me pillaron', 'c'], ['❌', 'No la cumplí', 'n']];
    el.innerHTML = [0, 1].map(i => `<div class="panel" style="margin-bottom:12px"><div class="muted small">Misión de ${nm(ctx, i)}</div><p>${fill(st.m[i], ctx.players, i)}</p>
      ${st.res[i] ? `<b class="t-gold">${opts.find(o => o[2] === st.res[i])[0]} ${opts.find(o => o[2] === st.res[i])[1]}</b>` : (!ctx.online || ctx.seat === i) ? `<div class="opts list">${opts.map(o => `<button class="opt" data-r="${i}:${o[2]}"><span class="img">${o[0]}</span><span class="lb">${o[1]}</span></button>`).join('')}</div>` : `<span class="muted small"><span class="waiting"></span> Esperando…</span>`}</div>`).join('');
    $$('[data-r]', el).forEach(b => b.onclick = () => { const [i, r] = b.dataset.r.split(':'); ctx.update({ [`res.${i}`]: r }); });
    if (st.res[0] && st.res[1] && !ctx._secEnd) {
      ctx._secEnd = true;
      const sc = [0, 0];
      [0, 1].forEach(i => { if (st.res[i] === 's') sc[i] += 3; if (st.res[i] === 'c') { sc[i] += 1; sc[1 - i] += 1; } });
      track('cards', 2);
      setTimeout(() => ctx.end({ winner: sc[0] === sc[1] ? null : sc[0] > sc[1] ? 0 : 1, lines: [`Puntos: ${sc[0]} – ${sc[1]}`], penalty: true }), 900);
    }
  },
});

// ------------------------------------------------------------- 12. Bomba Pasional (1 celular)
G({
  id: 'bomb', name: 'Bomba Pasional', icon: '💣', color: '#d2122e', online: false, realtime: true, cat: 'competir',
  how: ['La bomba tiene una mecha secreta de 20 a 45 segundos.', 'Lee la consigna y respóndela rápido; luego toca <b>Pasar</b> y entrega el celular.', 'Tu pareja recibe otra consigna… y así sucesivamente.', 'A quien le explote la bomba en las manos, ¡cumple el castigo! 💥'],
  run(ctx) {
    const el = ctx.body; let holder = Math.round(Math.random()), fuse, t0, raf, lost = [0, 0], rounds = 0;
    const list = shuffle(C.BOMB[ctx.level]);
    let qi = 0;
    const intro = () => {
      el.innerHTML = `${scoreboard(ctx, lost, null, lost.map(l => l + ' 💥'))}<div class="bomb">💣</div><p class="center muted">Ronda ${rounds + 1} de 3 · empieza <b class="t-gold">${nm(ctx, holder)}</b></p><button class="btn btn-red block" data-act="start">Encender mecha 🔥</button>`;
      $('[data-act=start]', el).onclick = start;
    };
    const start = () => { fuse = 20000 + Math.random() * 25000; t0 = performance.now(); show(); tick(); };
    const show = () => {
      el.innerHTML = `<div class="turn-label">Tiene la bomba: <b>${nm(ctx, holder)}</b></div><div class="bomb tick" id="bmb">💣</div>
        <div class="panel gold-edge center"><h2 class="brand" style="font-size:1.4rem">${esc(list[qi++ % list.length])}</h2></div><div class="sp"></div>
        <button class="btn btn-gold block" data-act="pass" style="padding:20px;font-size:1.15rem">Pasar 💣 ➜ ${nm(ctx, 1 - holder)}</button>`;
      $('[data-act=pass]', el).onclick = () => { holder = 1 - holder; vibrate(25); track('questions'); show(); };
    };
    const tick = () => {
      const left = fuse - (performance.now() - t0);
      const b = $('#bmb', el); if (b) b.classList.toggle('fast', left < 6000);
      if (Math.random() < (left < 6000 ? .25 : .06)) sfx.tick();
      if (left <= 0) return boom();
      raf = requestAnimationFrame(tick);
    };
    const boom = () => {
      sfx.boom(); vibrate([200, 80, 300]); confetti(innerWidth / 2, innerHeight / 3, 120);
      lost[holder]++; rounds++;
      el.innerHTML = `<div class="bomb" style="font-size:7rem">💥</div><h2 class="center brand">¡Le explotó a ${nm(ctx, holder)}!</h2>
        <div class="panel red-edge center"><div class="muted small">Castigo</div><b>${esc(pick(C.PENALTY[ctx.level]))}</b></div><div class="sp"></div>
        <button class="btn btn-gold block" data-act="nx">${rounds >= 3 ? 'Ver resultado' : 'Siguiente ronda'}</button>`;
      $('[data-act=nx]', el).onclick = () => {
        if (rounds >= 3) return ctx.end({ winner: lost[0] === lost[1] ? null : lost[0] < lost[1] ? 0 : 1, lines: [`Explosiones: ${lost[0]} – ${lost[1]}`], competitive: true });
        holder = 1 - holder; intro();
      };
    };
    ctx.cleanup = () => cancelAnimationFrame(raf);
    intro();
  },
});

// ------------------------------------------------------------- 13. Duelo de Reflejos (1 celular, pantalla dividida)
function splitScreen(ctx, inner) {
  const ov = document.createElement('div'); ov.className = 'split';
  ov.innerHTML = `<div class="half top" data-h="1"></div><div class="half bottom" data-h="0"></div><button class="iconbtn closex" data-x>✕</button>`;
  document.body.appendChild(ov);
  const close = () => ov.remove();
  ov.querySelector('[data-x]').onclick = () => { ctx.cleanup && ctx.cleanup(); close(); ctx.exit(); };
  return { ov, halves: [ov.querySelector('[data-h="0"]'), ov.querySelector('[data-h="1"]')], close, ...inner };
}
G({
  id: 'reflex', name: 'Duelo de Reflejos', icon: '⚡', color: '#f6dc85', online: false, realtime: true, cat: 'competir',
  how: ['Pongan el celular en la mesa: cada uno toma su mitad de la pantalla.', 'Esperen… cuando su mitad se ponga <b>DORADA</b>, ¡toquen lo más rápido posible!', 'Si tocas antes de tiempo, el punto es para tu pareja.', 'El primero en ganar 3 rondas gana. El perdedor cumple castigo.'],
  run(ctx) {
    const sc = [0, 0]; let phase = 'idle', timer, goAt;
    const s = splitScreen(ctx);
    const paint = (msg, cls = ['', '']) => s.halves.forEach((h, i) => { h.className = 'half ' + (i ? 'top ' : 'bottom ') + cls[i]; h.innerHTML = `<div><div class="who">${nm(ctx, i)}</div><div class="cnt t-gold">${sc[i]}</div><div class="msg">${msg[i] ?? msg}</div></div>`; });
    const round = () => {
      phase = 'wait'; paint('Espera el dorado…');
      timer = setTimeout(() => { phase = 'go'; goAt = performance.now(); sfx.tick(); s.halves.forEach((h, i) => { h.classList.add('go'); h.querySelector('.msg').textContent = '¡TOCA YA!'; }); }, 1400 + Math.random() * 2800);
    };
    const award = (w, msg) => {
      phase = 'res'; clearTimeout(timer); sc[w]++; sfx.ok(); vibrate(30);
      paint([w === 0 ? msg[0] : msg[1], w === 1 ? msg[0] : msg[1]], [w === 0 ? 'win' : 'lose', w === 1 ? 'win' : 'lose']);
      if (sc[w] >= 3) setTimeout(() => { s.close(); ctx.end({ winner: w, lines: [`Rondas: ${sc[0]} – ${sc[1]}`], penalty: true, competitive: true }); }, 1300);
      else setTimeout(round, 1500);
    };
    s.halves.forEach((h, i) => h.addEventListener('pointerdown', () => {
      if (phase === 'wait') award(1 - i, ['¡Punto! Se adelantó 😅', '¡Muy pronto! ✖']);
      else if (phase === 'go') award(i, [`¡Ganaste! ${Math.round(performance.now() - goAt)} ms`, 'Más lento… 🐢']);
    }));
    ctx.cleanup = () => clearTimeout(timer);
    paint('Toca para empezar'); phase = 'idle';
    s.ov.addEventListener('pointerdown', function st() { if (phase === 'idle') { s.ov.removeEventListener('pointerdown', st); setTimeout(round, 300); } });
    ctx.body.innerHTML = '<p class="center muted">Jugando en pantalla completa…</p>';
  },
});

// ------------------------------------------------------------- 14. Carrera de Toques (1 celular)
G({
  id: 'taps', name: 'Carrera de Toques', icon: '👆', color: '#d2122e', online: false, realtime: true, cat: 'competir',
  how: ['Cada uno toma su mitad de la pantalla.', 'Tras la cuenta regresiva, toquen su mitad lo más rápido posible durante 10 segundos.', '¡El que más toques haga gana!', 'El perdedor cumple un castigo del nivel.'],
  run(ctx) {
    const n = [0, 0]; let phase = 'idle', end;
    const s = splitScreen(ctx);
    const paint = (msg) => s.halves.forEach((h, i) => { h.innerHTML = `<div class="tapfill" style="width:${Math.min(100, n[i])}%"></div><div style="position:relative"><div class="who">${nm(ctx, i)}</div><div class="cnt t-gold">${n[i]}</div><div class="msg">${msg}</div></div>`; });
    paint('Toca para empezar');
    s.halves.forEach((h, i) => h.addEventListener('pointerdown', () => {
      if (phase === 'idle') { phase = 'count'; let c = 3; const cd = () => { if (c === 0) { phase = 'go'; end = performance.now() + 10000; sfx.ok(); loop(); return; } paint(String(c)); sfx.tick(); c--; setTimeout(cd, 700); }; cd(); return; }
      if (phase !== 'go') return;
      n[i]++; vibrate(5);
      h.querySelector('.cnt').textContent = n[i]; h.querySelector('.tapfill').style.width = Math.min(100, n[i]) + '%';
    }));
    const loop = () => {
      const left = end - performance.now();
      s.halves.forEach(h => { const m = h.querySelector('.msg'); if (m) m.textContent = (Math.max(0, left) / 1000).toFixed(1) + ' s'; });
      if (left > 0) return requestAnimationFrame(loop);
      phase = 'done'; sfx.win();
      const w = n[0] === n[1] ? null : n[0] > n[1] ? 0 : 1;
      s.halves.forEach((h, i) => h.classList.add(w === null ? 'go' : w === i ? 'win' : 'lose'));
      setTimeout(() => { s.close(); ctx.end({ winner: w, lines: [`Toques: ${n[0]} – ${n[1]}`], penalty: true, competitive: true }); }, 1500);
    };
    ctx.body.innerHTML = '<p class="center muted">Jugando en pantalla completa…</p>';
  },
});

// ------------------------------------------------------------- 15. Memoria de Corazones
const MEM = ['💋', '🌹', '💍', '🍷', '🔥', '🎁', '💌', '🍓'];
G({
  id: 'memory', name: 'Memoria de Corazones', icon: '🧩', color: '#c9ced6', online: true, cat: 'competir', levels: true,
  how: ['16 cartas boca abajo: encuentren las parejas.', 'Por turnos, cada uno voltea 2 cartas.', 'Si forman pareja, sumas un punto y sigues jugando.', 'Quien tenga más parejas gana; el perdedor cumple castigo.'],
  init: () => ({ cards: shuffle([...MEM, ...MEM]), open: [], done: [], turn: 0, scores: [0, 0] }),
  render(ctx, st, el) {
    el.innerHTML = scoreboard(ctx, st.scores, st.turn) + `<div class="turn-label">Turno de <b>${nm(ctx, st.turn)}</b></div>
      <div class="memory">${st.cards.map((c, i) => `<div class="mcard ${st.open.includes(i) ? 'open' : ''} ${st.done.includes(i) ? 'done' : ''}" data-i="${i}"><div class="in"><div class="b">Q</div><div class="f">${c}</div></div></div>`).join('')}</div>`;
    const myTurn = !ctx.online || ctx.seat === st.turn;
    if (st.open.length === 2 && myTurn && !ctx._memT) {
      ctx._memT = setTimeout(() => {
        ctx._memT = null;
        const [a, b] = st.open, ok = st.cards[a] === st.cards[b];
        const s = [...st.scores]; if (ok) s[st.turn]++;
        const done = ok ? [...st.done, a, b] : st.done;
        ok ? (sfx.ok(), vibrate(25)) : sfx.bad();
        if (done.length === st.cards.length) return ctx.end({ winner: s[0] === s[1] ? null : s[0] > s[1] ? 0 : 1, lines: [`Parejas: ${s[0]} – ${s[1]}`], penalty: true, competitive: true });
        ctx.update({ open: [], done, scores: s, turn: ok ? st.turn : 1 - st.turn });
      }, 850);
    }
    $$('.mcard', el).forEach(c => c.onclick = () => {
      const i = +c.dataset.i;
      if (!myTurn || st.open.length >= 2 || st.open.includes(i) || st.done.includes(i)) return;
      sfx.flip(); ctx.update({ open: [...st.open, i] });
    });
  },
});

// ------------------------------------------------------------- 16. Esto me pone (escala de calor)
G({
  id: 'heat', name: 'Termómetro de Pasión', icon: '🌡️', color: '#d2122e', online: true, cat: 'conocerse', minLevel: 'm',
  how: ['Aparece una situación o propuesta.', 'Cada uno califica en secreto qué tanto le gusta: ❄️ Nada · 🙂 Algo · 😍 Mucho · 🔥 ¡Ya!', 'Se revela al mismo tiempo: si ambos ponen 😍 o 🔥… ¡ya saben qué hacer esta noche!', 'Ideal para descubrir deseos compartidos sin vergüenza.'],
  init: (ctx) => ({ deck: shuffle(ctx.level === 'x' ? [...HEAT.x, ...HEAT.m] : HEAT.m).slice(0, 10), i: 0, r: {}, hits: [] }),
  render(ctx, st, el) {
    const q = st.deck[st.i], both = st.r[0] !== undefined && st.r[1] !== undefined;
    const SC = [['❄️', 'Nada'], ['🙂', 'Algo'], ['😍', 'Mucho'], ['🔥', '¡Ya!']];
    let h = dots(st.i, st.deck.length) + cardHTML(ctx, { id: 'h' + st.i, kind: 'Termómetro', big: '🌡️', text: esc(q), cls: lvlCls(ctx.level) });
    if (both) {
      const hot = st.r[0] >= 2 && st.r[1] >= 2;
      h += `<div class="panel center ${hot ? 'red-edge' : ''}"><div style="font-size:1.8rem">${SC[st.r[0]][0]} · ${SC[st.r[1]][0]}</div><b>${hot ? '¡Deseo compartido! 🔥 Agéndenlo.' : st.r[0] === st.r[1] ? 'Están en la misma sintonía' : 'Temperaturas distintas: ¡a conversarlo!'}</b></div><div class="sp"></div><button class="btn btn-gold block" data-act="next">Siguiente ➜</button>`;
    } else {
      const seat = ctx.online ? ctx.seat : (st.r[0] === undefined ? 0 : 1);
      if (ctx.online && st.r[seat] !== undefined) h += `<div class="center muted"><span class="waiting"></span><p>Esperando a ${nm(ctx, 1 - seat)}…</p></div>`;
      else h += `<div class="turn-label">Califica en secreto: <b>${nm(ctx, seat)}</b>${!ctx.online && seat === 1 ? ' (que no mire el otro 👀)' : ''}</div><div class="opts">${SC.map((o, i) => optBtn(o, i)).join('')}</div>`;
      el.innerHTML = h;
      $$('.opt', el).forEach(b => b.onclick = () => ctx.update({ [`r.${seat}`]: +b.dataset.i }));
      return;
    }
    el.innerHTML = h;
    $('[data-act=next]', el).onclick = (e) => {
      const hits = st.r[0] >= 2 && st.r[1] >= 2 ? [...st.hits, q] : st.hits;
      track('questions'); cardDone(ctx, e, 4);
      if (st.i + 1 >= st.deck.length) return ctx.end({ winner: null, title: `${hits.length} deseos compartidos 🔥`, lines: hits.length ? hits.map(x => '🔥 ' + x) : ['Sigan explorando: la confianza se construye jugando.'] });
      ctx.update({ i: st.i + 1, r: {}, hits });
    };
  },
});
const HEAT = {
  m: ['Un fin de semana sorpresa solo nosotros dos.', 'Bañarnos juntos con velas y música.', 'Una sesión de masajes por turnos.', 'Bailar pegados en la cocina.', 'Mandarnos mensajes coquetos todo el día.', 'Una cita a ciegas con venda en los ojos.', 'Besarnos bajo la lluvia.', 'Una noche de hotel en nuestra ciudad.', 'Dormir desnudos abrazados.', 'Una sesión de fotos sensual.', 'Ver una película romántica y no terminarla.', 'Darnos un baño de espuma con champaña.'],
  x: ['Usar una venda en los ojos.', 'Probar un juguete nuevo juntos.', 'Hacerlo en un lugar distinto de la casa.', 'Un juego de rol con disfraz.', 'Atar las manos suavemente.', 'Usar hielo y cera tibia.', 'Grabar audios atrevidos para el otro.', 'Hacerlo con un espejo cerca.', 'Una noche donde uno manda y el otro obedece.', 'Un striptease completo.', 'Usar comida en la intimidad.', 'Hacerlo al aire libre (con privacidad).', 'Una mañana entera en la cama.', 'Probar una posición nueva cada semana.'],
};

// ------------------------------------------------------------- Tests (pestaña Test)
export const COMPAT_GAME = duoQuiz({
  id: 'compat', name: 'Test de Compatibilidad', icon: '💑', color: '#d4af37', levels: false,
  endTitle: '¡Test completado! 💑',
  how: ['12 preguntas dinámicas sobre 6 áreas: comunicación, diversión, intimidad, futuro, dinero y rutina.', 'Cada uno responde sobre sí mismo/a sin ver las respuestas del otro.', 'Al final verán su porcentaje y los puntos fuertes y a conversar.', 'Cada vez salen preguntas diferentes: ¡repítanlo!'],
  pick: () => Object.keys(C.COMPAT_AREAS).flatMap(a => shuffle(C.COMPAT.filter(q => q.a === a)).slice(0, 2)).sort(() => Math.random() - .5),
  qText: (q) => esc(q.q),
  onResult(ctx, st) {
    const r = compatScore(st);
    S.user.best = Math.max(S.user.best || 0, r.total);
    S.user.history = [...(S.user.history || []), { d: Date.now(), t: 'compat', v: r.total }].slice(-20);
    track('tests'); reward(40, 30); confetti();
  },
  result(ctx, st) {
    const r = compatScore(st);
    const tier = r.total >= 85 ? ['Almas gemelas', '💫'] : r.total >= 70 ? ['Gran equipo', '💞'] : r.total >= 55 ? ['Complementarios', '✨'] : r.total >= 40 ? ['Opuestos que se atraen', '🧲'] : ['Chispa y desafío', '⚡'];
    const strong = r.items.filter(i => i.s === 1).slice(0, 3), talk = r.items.filter(i => i.s < .5).slice(0, 3);
    return `<div class="center"><div class="gauge">${ring(r.total / 100, 210, 14, 'gc')}<div class="val"><div><b class="t-gold" id="cpct">${r.total}%</b><div class="muted small">compatibles</div></div></div></div>
      <h2 class="brand" style="font-size:1.9rem">${tier[1]} ${tier[0]}</h2><p class="muted">${esc(ctx.players[0].name)} & ${esc(ctx.players[1].name)}</p></div>
      <div class="sp"></div><div class="panel"><div class="bars">${Object.entries(r.areas).map(([k, v]) => `<div class="bar-row"><div class="lbl"><span>${C.COMPAT_AREAS[k].icon} ${C.COMPAT_AREAS[k].name}</span><b>${v}%</b></div><div class="bar"><i data-w="${v}"></i></div></div>`).join('')}</div></div>
      ${strong.length ? `<div class="section-title"><h3>💞 Donde coinciden</h3></div><div class="list">${strong.map(i => `<div class="item done"><div class="ic">${i.q.o[i.a][0]}</div><div class="body"><b>${esc(i.q.q)}</b><span>Ambos: ${esc(i.q.o[i.a][1])}</span></div></div>`).join('')}</div>` : ''}
      ${talk.length ? `<div class="section-title"><h3>🗣️ Para conversar</h3></div><div class="list">${talk.map(i => `<div class="item"><div class="ic">${i.q.o[i.a][0]}${i.q.o[i.b][0]}</div><div class="body"><b>${esc(i.q.q)}</b><span>${esc(ctx.players[0].name)}: ${esc(i.q.o[i.a][1])} · ${esc(ctx.players[1].name)}: ${esc(i.q.o[i.b][1])}</span></div></div>`).join('')}</div>` : ''}
      <div class="sp"></div><button class="btn btn-gold block" data-act="finish">Terminar</button>`;
  },
});
function compatScore(st) {
  const areas = {}, items = [];
  st.qs.forEach((q, i) => {
    const a = st.ans[0][i], b = st.ans[1][i], d = Math.abs(a - b);
    const s = d === 0 ? 1 : d === 1 ? .62 : d === 2 ? .3 : .12;
    (areas[q.a] ||= []).push(s); items.push({ q, a, b, s });
  });
  const out = {}; let sum = 0, n = 0;
  for (const [k, v] of Object.entries(areas)) { out[k] = Math.round(v.reduce((x, y) => x + y, 0) / v.length * 100); sum += v.reduce((x, y) => x + y, 0); n += v.length; }
  return { total: Math.round(sum / n * 100), areas: out, items: items.sort((x, y) => y.s - x.s) };
}

export const LOVE_GAME = {
  id: 'love', name: 'Lenguajes del Amor', icon: '💗', color: '#d2122e', online: false, levels: false, solo: true,
  how: ['10 preguntas rápidas: elige la opción que más te haga sentir amado/a.', 'Descubre tu lenguaje del amor principal.', 'Háganlo los dos y aprendan a amarse en el idioma del otro.'],
  init: () => ({ i: 0, a: [] }),
  render(ctx, st, el) {
    if (st.i >= C.LOVE_LANG_Q.length) {
      const cnt = { P: 0, T: 0, R: 0, S: 0, C: 0 }; st.a.forEach(k => cnt[k]++);
      const sorted = Object.entries(cnt).sort((a, b) => b[1] - a[1]), top = C.LOVE_LANG[sorted[0][0]];
      if (!ctx._lr) { ctx._lr = 1; track('tests'); reward(30, 20); confetti(); }
      el.innerHTML = `<div class="center"><div style="font-size:4.5rem">${top.icon}</div><div class="muted small">Tu lenguaje principal</div><h2 class="brand t-gold" style="font-size:2rem">${top.name}</h2><p class="muted">${top.tip}</p></div>
        <div class="sp"></div><div class="panel"><div class="bars">${sorted.map(([k, v]) => `<div class="bar-row"><div class="lbl"><span>${C.LOVE_LANG[k].icon} ${C.LOVE_LANG[k].name}</span><b>${v * 10}%</b></div><div class="bar"><i data-w="${v * 10}"></i></div></div>`).join('')}</div></div>
        <div class="sp"></div><div class="actions"><button class="btn btn-ghost" data-act="again">Otra persona</button><button class="btn btn-gold" data-act="fin">Terminar</button></div>`;
      animateRings(el);
      $('[data-act=again]', el).onclick = () => { ctx._lr = 0; ctx.update({ $: { i: 0, a: [] } }); };
      $('[data-act=fin]', el).onclick = () => ctx.exit();
      return;
    }
    const q = C.LOVE_LANG_Q[st.i];
    el.innerHTML = `${dots(st.i, 10)}<h2 class="center brand" style="font-size:1.5rem;margin:8px 0 18px">¿Qué te hace sentir más amado/a?</h2><div class="opts two">${q.map((o, i) => optBtn(o, i)).join('')}</div>`;
    $$('.opt', el).forEach(b => b.onclick = () => { b.classList.add('sel'); track('questions'); setTimeout(() => ctx.update({ i: st.i + 1, a: [...st.a, q[+b.dataset.i][2]] }), 200); });
  },
};

export const CATS = {
  cartas: { name: 'Cartas y retos', icon: '🃏' },
  conocerse: { name: 'Para conocerse', icon: '💬' },
  azar: { name: 'Azar y deseo', icon: '🎲' },
  competir: { name: 'Minijuegos y competencia', icon: '⚡' },
  misiones: { name: 'Misiones', icon: '🎯' },
};
export const findGame = (id) => GAMES.find(g => g.id === id) || (id === 'compat' ? COMPAT_GAME : id === 'love' ? LOVE_GAME : null);

// =====================================================================
//  RUNNER: monta un juego en una vista
// =====================================================================
export function runGame(view, game, { level = 's', room = null, players, onExit }) {
  const ctx = { game, level, players, room, online: !!room, seat: room ? room.seat : null, st: null, _key: null };
  view.innerHTML = `<div class="game-head"><button class="iconbtn" data-back>←</button><div class="gname"><span class="t-silver">${esc(game.name)}</span></div><button class="iconbtn" data-how>?</button></div>
    ${game.levels === false && !game.solo ? '' : game.solo ? '' : `<div class="center" style="margin:-6px 0 12px"><span class="chip on ${C.LEVELS[level].cls}" style="cursor:default">${C.LEVELS[level].icon} ${C.LEVELS[level].name}</span>${room ? ` <span class="tag">📡 Sala ${room.code}</span>` : ''}</div>`}
    <div data-body></div>`;
  ctx.body = view.querySelector('[data-body]');
  let exited = false;
  ctx.exit = () => { if (exited) return; exited = true; ctx.cleanup && ctx.cleanup(); if (room) room.leave(); onExit && onExit(); };
  view.querySelector('[data-back]').onclick = async () => { if (await confirmBox('¿Salir del juego?', 'Se perderá el progreso de esta partida.', 'Salir')) ctx.exit(); };
  view.querySelector('[data-how]').onclick = () => howTo(game);

  const render = () => {
    if (exited) return;
    const key = JSON.stringify(ctx.st);
    if (key === ctx._key) return;
    ctx._key = key;
    if (ctx.st && ctx.st.over) return endScreen(ctx, ctx.st.over);
    game.render(ctx, ctx.st, ctx.body);
  };
  ctx.update = (patch) => {
    ctx.st = applyPatch(ctx.st, patch);
    render();
    if (room) room.send(patch);
  };
  ctx.end = (res) => {
    if (game.realtime) { ctx.st = { over: res }; ctx._key = null; return endScreen(ctx, res); }
    ctx.update({ over: res });
  };
  ctx.restart = () => {
    ctx._lastCard = null; ctx._rewarded = false; ctx._quizRewarded = false; ctx._secEnd = false; ctx._lr = 0;
    if (game.realtime) { ctx.st = null; return game.run(ctx); }
    ctx.update({ $: game.init(ctx) });
  };

  if (game.realtime) { game.run(ctx); return ctx; }
  if (room) {
    room.connect((st, type) => {
      if (type === 'closed') { toast('Tu pareja salió de la partida', '👋'); return ctx.exit(); }
      if (type === 'join' && room.seat === 0 && !st) { ctx.players = room.playersList(); ctx.update({ $: game.init(ctx) }); return; }
      if (!st) { ctx.body.innerHTML = `<div class="pass"><div class="big">📡</div><h2 class="brand">Sala <span class="t-gold">${room.code}</span></h2><p class="muted">${room.seat === 0 ? 'Comparte este código: tu pareja lo ingresa en <b>Unirse a partida</b>.' : 'Conectando con tu pareja…'}</p><div class="room-code t-gold">${room.code}</div><span class="waiting"></span></div>`; return; }
      ctx.players = room.playersList();
      ctx.st = st; render();
    });
  } else { ctx.st = game.init(ctx); render(); }
  return ctx;
}

function endScreen(ctx, res) {
  const el = ctx.body;
  const w = res.winner;
  if (!ctx._rewarded) {
    ctx._rewarded = true;
    const hot = ctx.level === 'x' && ctx.game.levels !== false;
    const mineWon = w !== null && w !== undefined && (ctx.online ? w === ctx.seat : true);
    const xp = 25 + (ctx.level === 'm' ? 5 : ctx.level === 'x' ? 10 : 0) + (mineWon && res.competitive ? 10 : 0);
    const coins = 15 + (mineWon && res.competitive ? 10 : 0);
    track('games'); if (hot) track('hot'); if (mineWon && res.competitive) track('wins');
    reward(xp, coins); ctx._gain = { xp, coins };
    if (!res.quiet) { sfx.win(); confetti(); }
  }
  const pen = res.penalty && w !== null && w !== undefined ? pick(C.PENALTY[ctx.level]) : null;
  el.innerHTML = `<div class="center" style="padding-top:10px">
    <div style="font-size:4.6rem;animation:beat 2s infinite">${w === null || w === undefined ? '💞' : '🏆'}</div>
    <h2 class="brand" style="font-size:2rem">${res.title ? res.title : w === null || w === undefined ? '¡Empate de amor!' : `¡Gana ${nm(ctx, w)}!`}</h2>
    ${(res.lines || []).map(l => `<p class="muted">${l}</p>`).join('')}
    ${pen ? `<div class="panel red-edge" style="margin:14px 0"><div class="muted small">Castigo para ${nm(ctx, 1 - w)}</div><b>${esc(pen)}</b></div>` : ''}
    <div class="row" style="justify-content:center;gap:12px;margin:16px 0"><span class="coins">⭐ +${ctx._gain.xp} XP</span><span class="coins">💰 +${ctx._gain.coins}</span></div>
    <div class="actions"><button class="btn btn-ghost" data-act="exit">Salir</button><button class="btn btn-gold" data-act="again">Jugar otra vez</button></div></div>`;
  $('[data-act=exit]', el).onclick = () => ctx.exit();
  $('[data-act=again]', el).onclick = () => ctx.restart();
}

export function howTo(game) {
  modal(`<div class="center"><div style="font-size:3rem">${game.icon}</div><h2>${esc(game.name)}</h2>
    <div class="row" style="justify-content:center;gap:6px;flex-wrap:wrap">${game.online ? '<span class="tag">📱📱 2 celulares</span>' : ''}<span class="tag">📱 1 celular</span>${game.levels === false ? '' : '<span class="tag">🤍 💛 🔥 Niveles</span>'}</div></div>
    <ol class="steps">${game.how.map(s => `<li><span>${s}</span></li>`).join('')}</ol>
    <button class="btn btn-gold block" data-close>¡Entendido!</button>`);
}
