let artworks = [];
const $ = s => document.querySelector(s);
const root = document.documentElement, main = $('main'), music = $('#music'), player = $('#player'), playButton = $('#play'), volume = $('#volume');
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const store = { get: () => { try { return localStorage.getItem('theme'); } catch (e) {} }, set: v => { try { localStorage.setItem('theme', v); } catch (e) {} } };

/* ---- Jolly: swapped words ---- */
const WORDS = {
  Noun: 'Angel,Carol,Carolers,Chestnut,Chimney,Christmas card,Christmas tree,December,Christmas,Elf,Father Christmas,Feast,Gingerbread,Snow,Gingerbread House,Snowman,Jack Frost,Mistletoe,Myrrh,North Pole,Plum Pudding,Rudolph,Santa,Present,Scrooge,Sleigh,Sleigh Bell',
  Verb: 'decorated,put up,lit up,untangled,wrapped up,exchanged,gave,baked,gifted,ate,got together,gathered,celebrated,rejoiced,sung,wished,sled,shoveled,felt jolly,danced',
  Adjective: 'cozy,jovial,jubilant,convivial,sparkly,merry,jolly,happy,pretty,festive,evergreen,snug,fragrant,homely,cheerful,joyful,magical,glittering,radiant,snowy,frosty,wintry,icy,traditional,tasty,bountiful,generous,thoughtful'
};
const SKIP = ['Pronoun', 'Determiner', 'Preposition', 'Conjunction', 'Auxiliary', 'Copula', 'Modal', 'Value', 'Negative'];
const FONTS = ['Kingthings Eggypeg.ttf', 'ChristmasShineFONT.otf', 'CHRISTMAS SOUNDS.ttf', 'MountainsofChristmas-Regular.ttf', 'Holiday Notes.otf', 'KerstKaarten.ttf', 'SnowtopCaps.ttf', 'CandyTime.ttf', 'Chrisye.otf'];
const COLORS = ['#ff4d57', '#ff7a8a', '#ff9f43', '#ffd24a', '#fff1a8', '#6be37a', '#9dffc9', '#6fd6ff', '#c9a8ff', '#fff'];
FONTS.forEach((f, i) => document.fonts.add(new FontFace('j' + i, `url("/assets/fonts/${encodeURI(f)}")`)));
const pick = a => a[Math.floor(Math.random() * a.length)];

function jollify(p, text) {
  if (typeof nlp !== 'function') return p.append(text);
  for (const t of nlp(text).docs.flat()) {
    const tags = [...t.tags];
    const kind = !SKIP.some(s => tags.includes(s)) && ['Verb', 'Adjective', 'Noun'].find(k => tags.includes(k));
    if (!kind || t.text.length < 3) { p.append((t.pre || '') + t.text + (t.post || '')); continue; }
    let word = pick(WORDS[kind].split(','));
    if (/^[A-Z]/.test(t.text)) word = word[0].toUpperCase() + word.slice(1);
    const span = el('span', {}, word);
    span.style.cssText = `color:${pick(COLORS)};font-family:j${Math.floor(Math.random() * FONTS.length)}`;
    p.append(t.pre || '', span, t.post || '');
  }
}

/* ---- Pages: /, /jolly, /story1, /story1/jolly ---- */
function render() {
  const [, n, jollyPart] = location.pathname.match(/^\/(?:story(\d+))?\/?(jolly)?\/?$/) || [];
  const jolly = !!jollyPart;
  const index = artworks.findIndex(a => a.number === Number(n)), art = artworks[index];
  if (n && !art) return go(jolly ? '/jolly' : '/', true);
  const mode = jolly ? 'jolly' : store.get() === 'light' ? 'light' : 'dark';
  const url = a => '/story' + a.number + (jolly ? '/jolly' : '');
  root.className = mode + (art ? ' story' : '');
  document.querySelectorAll('#switch button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  const name = jolly ? 'Christmaswelsch' : 'Kauderwelsch';
  $('h1').textContent = name;
  document.title = art ? art.title + ' – ' + name : name;
  document.querySelectorAll('header a, footer a[href^="/"]').forEach(a => a.setAttribute('href', jolly ? '/jolly' : '/'));
  main.className = art ? '' : 'gallery';

  if (!art) {
    main.replaceChildren(...artworks.map((a, i) => {
      const img = el('img', { alt: '', loading: 'lazy' });
      img.onerror = () => img.remove();
      img.src = `assets/story images/${a.number}_square.webp?v=${a.v || 0}`;
      const card = el('a', { href: url(a), className: 'card' }, el('div', {}, img), a.title, ...(a.draft ? [el('small', {}, 'Draft')] : []));
      card.style.setProperty('--i', i);
      return card;
    }));
  } else {
    const img = el('img', { className: 'art', alt: art.title });
    img.onerror = () => img.remove();
    img.src = `assets/story images/${art.number}_wide.webp?v=${art.v || 0}`;
    const paragraphs = art.story.map(text => { const p = el('p'); jolly ? jollify(p, text) : p.append(text); return p; });
    const link = (a, label) => a ? el('a', { href: url(a) }, label) : el('span');
    main.replaceChildren(img, el('article', { className: art.type === 'poem' ? 'poem' : '' },
      el('h2', {}, art.title), ...paragraphs,
      el('nav', {}, link(artworks[index - 1], '← Previous'), link(artworks[index + 1], 'Next →'))));
  }

  const back = $('#back');
  back.hidden = !art;
  back.href = art ? (jolly ? '/jolly' : '/') : 'https://www.herrhebeler.de/';
  back.querySelector('span').textContent = art ? 'Gallery' : 'Back';
  player.hidden = !jolly;
  if (jolly) { loadWords(); music.play().catch(() => {}); snow(); } else music.pause();
}

function loadWords() {
  if (window.nlp || $('#nlp')) return;
  document.head.append(el('script', { id: 'nlp', src: 'assets/vendor/compromise.min.js', onload: () => { if (location.pathname.includes('story')) render(); } }));
}

/* Navigating without reloading keeps the music playing */
function go(path, replace) {
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  if (replace) return render();
  if (page(path) === shownPage) crossfade();
  else show();
}

/* Loading screen: fade out, swap the page, wait for its pictures (4s at most), fade in */
const loader = $('#loader');
let turn = 0;
function loaded(img) {
  return img.complete ? null : new Promise(done => { img.addEventListener('load', done); img.addEventListener('error', done); });
}
async function show(first) {
  const mine = ++turn;
  if (!first) {
    loader.classList.remove('done');
    await new Promise(r => setTimeout(r, 400));
    if (mine !== turn) return;
  }
  main.classList.remove('still');
  shownPage = page(location.pathname);
  render();
  scrollTo(0, 0);
  const background = new Image();
  background.src = (getComputedStyle(document.body).backgroundImage.match(/url\("(.*)"\)/) || [])[1] || '';
  const pictures = [background, ...[...main.querySelectorAll('img')].slice(0, 4)];
  await Promise.race([Promise.all(pictures.map(loaded)), new Promise(r => setTimeout(r, 4000))]);
  if (mine === turn) loader.classList.add('done');
}
document.addEventListener('click', e => {
  const a = e.target.closest('a');
  if (!a || a.origin !== location.origin || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  go(a.pathname);
});
$('#switch').onclick = e => {
  const mode = e.target.dataset.mode;
  if (!mode) return;
  if (mode !== 'jolly') store.set(mode);
  const base = location.pathname.replace(/\/?jolly\/?$/, '').replace(/\/$/, '');
  go(mode === 'jolly' ? base + '/jolly' : base || '/');
};
addEventListener('popstate', () => show());
const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
function playIcon() {
  playButton.innerHTML = icon(music.paused ? 'M8 5.5v13l11-6.5z' : 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z');
  playButton.ariaLabel = music.paused ? 'Play music' : 'Pause music';
}
playButton.onclick = () => music.paused ? music.play() : music.pause();
music.onplay = music.onpause = playIcon;
try { volume.value = localStorage.getItem('musicVolume') ?? 50; } catch (e) {}
music.volume = volume.value / 100;
volume.oninput = () => {
  music.volume = volume.value / 100;
  try { localStorage.setItem('musicVolume', volume.value); } catch (e) {}
};
playIcon();

/* Back returns to wherever you came from */
$('#back').onclick = e => {
  if (!location.pathname.includes('story') && history.length > 1) { e.preventDefault(); history.back(); }
};

/* Slow fade between themes: the old background stays on top of the new one and fades out */
const page = path => path.replace(/\/?jolly\/?$/, '').replace(/\/$/, '');
let shownPage = page(location.pathname);
async function crossfade() {
  const old = getComputedStyle(document.body);
  const ghost = el('div', { className: 'ghost' });
  ghost.style.backgroundImage = old.backgroundImage;
  ghost.style.backgroundColor = old.backgroundColor;
  document.body.append(ghost);
  render();
  main.classList.add('still');
  const next = new Image();
  next.src = (getComputedStyle(document.body).backgroundImage.match(/url\("(.*)"\)/) || [])[1] || '';
  await Promise.race([loaded(next), new Promise(r => setTimeout(r, 1500))]);
  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 4000;
  ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'forwards' }).onfinish = () => ghost.remove();
}

/* ---- Snow ---- */
const canvas = $('#snow'), ctx = canvas.getContext('2d');
const flakes = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 3 }));
let snowing = false;
function snow() {
  if (snowing || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  snowing = true;
  (function frame() {
    if (!root.classList.contains('jolly')) return snowing = false;
    if (canvas.width !== innerWidth || canvas.height !== innerHeight) { canvas.width = innerWidth; canvas.height = innerHeight; }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fffc';
    for (const f of flakes) {
      f.y = (f.y + f.r * .00035) % 1;
      ctx.beginPath();
      ctx.arc(f.x * canvas.width + Math.sin(f.y * 20 + f.r * 9) * 15, f.y * canvas.height, f.r, 0, 7);
      ctx.fill();
    }
    requestAnimationFrame(frame);
  })();
}

const old = location.hash.match(/^#story-(\d+)$/);
if (old) history.replaceState(null, '', '/story' + old[1]);
fetch('/stories.json', { cache: 'no-store' }).then(r => r.json()).then(list => { artworks = list; show(true); });
