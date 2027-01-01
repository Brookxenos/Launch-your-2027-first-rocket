/* ==========================================================
   New Year Rocket Launch - Coding Stella
   Greet a friend by adding names to the link:
   index.html?name=Rahul&from=Priya
   ========================================================== */

/* ---------- 1. Settings ---------- */

const YEAR = 2027;

// How long each part takes, in seconds
const TIME = {
  fuse: 2.6,       // the fuse burns
  shudder: 0.4,    // the rocket shakes in the bottle
  flight: 1.5,     // the rocket flies
  pause: 0.32,     // a silent moment before the explosion
  explosion: 0.85, // sparks fly before they write the old year
  oldYear: 1.9,    // the old year stays in the sky
  newYear: 2.8,    // the new year stays in the sky
  wish: 2.4        // the wish is alone before the share card appears
};

const COLORS = {
  cream: "#fff1d2",
  marigold: "#f4ad1e",
  orange: "#e8556a",
  red: "#d94228",
  teal: "#3ca082"
};
const COLOR_LIST = Object.values(COLORS);

// Positions inside the SVG drawing
const ROCKET_HOME = { x: 165, y: 330 };
const MATCH_HOME = { x: 419, y: 449, angle: 8 };
const MATCH_LENGTH = 69;    // from the fingers to the match head
const FLOOR = 512;

/* ---------- 2. Elements and helpers ---------- */

const $ = (id) => document.getElementById(id);

const root = document.documentElement;
const scene = $("scene");
const sky = $("sky").getContext("2d");        // stars and city
const fx = $("fx").getContext("2d");          // sparks, smoke and paper
const textCanvas = $("text");
const gl = textCanvas.getContext("webgl") || textCanvas.getContext("experimental-webgl"); // glowing text
const fusePath = $("fusePath");
const groundParts = document.querySelectorAll(".ground");

const FUSE_LENGTH = fusePath.getTotalLength();
const FUSE_TIP = fusePath.getPointAtLength(FUSE_LENGTH);

// True when the visitor asked their device for less motion
const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

const rand = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (from, to, amount) => from + (to - from) * amount;
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const toRadians = (degrees) => (degrees * Math.PI) / 180;

// Turns a direction and a speed into sideways and downward speed
const fly = (angle, speed) => ({ vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
const randomAngle = () => rand(0, Math.PI * 2);

// Moves one particle: it slows down, falls and travels on
function move(p, dt, drag, gravity) {
  const slow = Math.exp(-drag * dt);
  p.vx *= slow;
  p.vy = p.vy * slow + gravity * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

// Makes every particle older and removes the ones that are finished
const keepAlive = (list, dt) => list.filter((p) => (p.age += dt) < p.life);

/* ---------- 3. Names from the link ---------- */

const linkData = new URLSearchParams(location.search);

function readText(key, maxLen) {
  const value = (linkData.get(key) || "").replace(/\s+/g, " ").trim();
  return [...value].slice(0, maxLen).join("");
}

const friend = readText("name", 20);
const sender = readText("from", 20);
const initialWish = readText("wish", 90);
let activeWish = initialWish;

function updateWishCount() {
  const len = [...$("wishMsg").value].length;
  $("wishCount").textContent = `${len}/90`;
}

function getHeading() {
  if (friend && sender) return `${friend}, ${sender} sent you a rocket`;
  if (friend) return `${friend}, this rocket is for you`;
  if (sender) return `${sender} sent you a rocket`;
  return `Light the first rocket of ${YEAR}`;
}

function showNames() {
  const heading = getHeading();
  const longestWord = Math.max(...heading.split(" ").map((word) => word.length));

  $("title").textContent = heading;
  $("title").style.setProperty("--letters", longestWord);   // the CSS makes long names smaller
  $("rocketYear").textContent = YEAR;
  $("sender").value = friend;       // whoever got a rocket can send the next one

  const received = $("wishReceived");
  if (initialWish) {
    received.textContent = sender ? `“${initialWish}” — ${sender}` : `“${initialWish}”`;
    received.hidden = false;
  } else {
    received.hidden = true;
  }
  updateWishCount();
}

/* ---------- 4. What is happening right now ---------- */

let width, height, pixelRatio;
let view = { scale: 1, x: 0, y: 0 };    // where the SVG drawing sits on the screen

let state = "idle";     // idle > burning > flying > floating > burst > done
let clock = 0;          // seconds since the state changed
let nextStep = 0;       // next step of the sky show
let nextFirework = 0;   // seconds until the next small firework
let camera = 0;         // 0 = on the terrace, 1 = up in the sky
let cameraSpeed = 0;
let shake = { power: 0, x: 0, y: 0 };

const pointer = { x: -999, y: -999 };
const rocket = { x: 0, y: 0, angle: 0, scale: 1 };
const match = { ...MATCH_HOME, held: false, lit: false, burnt: false, autoTime: null, lean: 0 };
const flash = { x: 0, y: 0, power: 0, color: COLORS.marigold };

let sparks = [];
let smoke = [];
let paper = [];
let rings = [];
let farSparks = [];
let dots = [];          // the glowing dots that write the text
let dotsFade = 1;
let shownText = null;   // null, "oldYear", "newYear" or "wish"

function setState(next) {
  state = next;
  clock = 0;
}

/* ---------- 5. Screen size ---------- */

const toScreen = (x, y) => ({ x: x * view.scale + view.x, y: y * view.scale + view.y });
const toDrawing = (x, y) => ({ x: (x - view.x) / view.scale, y: (y - view.y) / view.scale });
const smallSide = () => Math.min(width, height);

// How far the terrace has moved down, in SVG units
const groundShift = () => (camera * height * 1.15) / view.scale;

function resize() {
  const newWidth = innerWidth !== width;
  width = innerWidth;
  height = innerHeight;
  if (width < 1 || height < 1) return;
  pixelRatio = Math.min(devicePixelRatio || 1, 2);

  for (const ctx of [sky, fx, gl]) {
    if (!ctx) continue;
    ctx.canvas.width = width * pixelRatio;
    ctx.canvas.height = height * pixelRatio;
  }
  sky.scale(pixelRatio, pixelRatio);
  fx.scale(pixelRatio, pixelRatio);
  gl?.viewport(0, 0, gl.canvas.width, gl.canvas.height);

  scene.style.transform = "";
  const matrix = scene.getScreenCTM();
  if (matrix) view = { scale: matrix.a, x: matrix.e, y: matrix.f };

  const typingInBoard = !newWidth && document.activeElement?.closest("#share");
  if (newWidth) buildCity();       // a phone keyboard only changes the height
  if (!typingInBoard) {
    prepareTexts();
    if (shownText) writeText(shownText, false);
    if (root.classList.contains("board-open")) {
      root.style.setProperty("--board-h", `${$("share").offsetHeight}px`);
    }
    flowerGarden.resize(newWidth);
  }
  syncVisualViewport();
}

function syncVisualViewport() {
  const vv = window.visualViewport;
  const vvH = vv ? vv.height : window.innerHeight;
  const kbInset = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
  root.style.setProperty("--vv-h", `${Math.round(vvH)}px`);
  root.style.setProperty("--kb-inset", `${Math.round(kbInset)}px`);
}

/* ---------- 6. Sky, clouds and city ---------- */

const stars = Array.from({ length: 170 }, () => ({
  x: Math.random(),
  y: rand(-0.4, 0.75),
  size: rand(0.5, 1.7),
  speed: rand(0.6, 2.4),
  phase: rand(0, 6)
}));

// Clouds wait above the screen and rush past during the flight
const clouds = Array.from({ length: 7 }, (_, i) => ({
  x: rand(-0.1, 0.9),
  y: -0.35 - i * 0.16,
  size: rand(0.7, 1.5),
  speed: rand(2.4, 3)
}));

const CLOUD = { width: 420, height: 170 };
const cloudPicture = document.createElement("canvas");

const EDGE = 30;            // extra city outside the screen, seen when it shakes
const city = document.createElement("canvas");
const cityCtx = city.getContext("2d");
let darkWindows = [];

let nextFarFirework = 1.2;

function buildCloud() {
  cloudPicture.width = CLOUD.width;
  cloudPicture.height = CLOUD.height;
  const ctx = cloudPicture.getContext("2d");
  ctx.globalAlpha = 0.6;

  for (let i = 0; i < 26; i++) {
    const side = rand(-1, 1);
    const size = 74 - Math.abs(side) * 40;    // big puffs in the middle, small ones at the ends
    const x = CLOUD.width / 2 + side * 150;
    ctx.drawImage(smokeGlow, x - size, 118 - size * rand(0.9, 1.3), size * 2, size * 1.6);
  }
}

function buildCity() {
  city.width = width + EDGE * 2;
  city.height = height * 0.42 + EDGE;
  darkWindows = [];

  buildRow("#1d3b4e", 1, false);      // far away
  buildRow("#112636", 0.72, true);    // close
}

function buildRow(color, size, hasWindows) {
  let x = -20;
  while (x < city.width) {
    const w = rand(38, 96);
    const top = city.height * (1 - size * rand(0.42, 0.95));

    cityCtx.fillStyle = color;
    cityCtx.fillRect(x, top, w, city.height - top);
    addRoof(x, top, w);
    if (hasWindows) addWindows(x, top, w);
    x += w + rand(-4, 10);
  }
}

function addRoof(x, top, w) {
  if (Math.random() < 0.4) {
    // Water tank on two legs
    const tank = x + w * 0.2;
    cityCtx.fillRect(tank, top - 12, 18, 9);
    cityCtx.fillRect(tank + 2, top - 4, 2, 4);
    cityCtx.fillRect(tank + 14, top - 4, 2, 4);
  } else if (Math.random() < 0.4) {
    // Antenna
    const pole = x + w * 0.6;
    cityCtx.fillRect(pole, top - 22, 2, 22);
    cityCtx.fillRect(pole - 6, top - 18, 14, 2);
  }
}

function addWindows(x, top, w) {
  for (let wy = top + 12; wy < city.height - 10; wy += 17) {
    for (let wx = x + 9; wx < x + w - 10; wx += 14) {
      if (Math.random() < 0.2) lightWindow(wx, wy, rand(0.35, 0.9));
      else darkWindows.push({ x: wx, y: wy });
    }
  }
}

function lightWindow(x, y, brightness) {
  cityCtx.globalAlpha = brightness;
  cityCtx.fillStyle = "#ffd97d";
  cityCtx.fillRect(x, y, 5, 8);
  cityCtx.globalAlpha = 1;
}

// After the explosion people wake up and switch on their lights
function wakeCity(dt) {
  if (!shownText || darkWindows.length < 40 || Math.random() > dt * 26) return;
  const index = Math.floor(Math.random() * darkWindows.length);
  const [spot] = darkWindows.splice(index, 1);
  lightWindow(spot.x, spot.y, rand(0.6, 1));
}

function drawStars(time) {
  const stretch = Math.abs(cameraSpeed) * height * 0.026;   // stars become lines during the flight
  sky.fillStyle = COLORS.cream;
  for (const star of stars) {
    const tail = stretch * star.size;
    const y = (star.y + camera * 0.35) * height;
    sky.globalAlpha = 0.45 + 0.4 * Math.sin(time * star.speed + star.phase);
    sky.fillRect(star.x * width, y - tail, star.size, star.size + tail);
  }
  sky.globalAlpha = 1;
}

// Tiny fireworks from other rooftops, far behind the city
function drawFarFireworks(dt) {
  nextFarFirework -= dt;
  if (state === "idle" && !calm && nextFarFirework < 0) {
    nextFarFirework = rand(1.8, 4);
    const x = rand(0.05, 0.95) * width;
    const y = rand(0.5, 0.66) * height;
    const color = pick(COLOR_LIST);
    for (let i = 0; i < 26; i++) {
      const angle = (i / 26) * Math.PI * 2;
      farSparks.push({ x, y, ...fly(angle, rand(24, 38)), color, age: 0, life: 1.3 });
    }
  }

  farSparks = keepAlive(farSparks, dt);
  for (const p of farSparks) {
    move(p, dt, 1.5, 14);
    sky.globalAlpha = 0.75 * (1 - p.age / p.life);
    sky.fillStyle = p.color;
    sky.fillRect(p.x, p.y, 1.8, 1.8);
  }
  sky.globalAlpha = 1;
}

function drawClouds() {
  if (camera < 0.02 || camera > 0.98) return;
  sky.globalAlpha = 0.5;
  for (const cloud of clouds) {
    const w = CLOUD.width * cloud.size;
    const y = (cloud.y + camera * cloud.speed) * height;
    sky.drawImage(cloudPicture, cloud.x * width - w / 4, y, w, CLOUD.height * cloud.size);
  }
  sky.globalAlpha = 1;
}

let shootingStars = [];
let nextShootingStar = 2.4;

function drawShootingStars(dt) {
  nextShootingStar -= dt;
  if (!calm && nextShootingStar <= 0 && (state === "idle" || state === "done")) {
    nextShootingStar = rand(3.5, 7.5);
    shootingStars.push({
      x: rand(0.1, 0.75) * width,
      y: rand(0.05, 0.34) * height,
      vx: rand(260, 420),
      vy: rand(90, 170),
      age: 0,
      life: rand(0.55, 0.9)
    });
  }

  shootingStars = keepAlive(shootingStars, dt);
  for (const s of shootingStars) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    const t = s.age / s.life;
    const alpha = Math.sin(t * Math.PI) * 0.85;
    const len = 0.14;
    const grad = sky.createLinearGradient(s.x, s.y, s.x - s.vx * len, s.y - s.vy * len);
    grad.addColorStop(0, `rgba(255, 241, 210, ${alpha})`);
    grad.addColorStop(0.5, `rgba(244, 173, 30, ${alpha * 0.45})`);
    grad.addColorStop(1, "rgba(244, 173, 30, 0)");
    sky.strokeStyle = grad;
    sky.lineWidth = 2;
    sky.lineCap = "round";
    sky.beginPath();
    sky.moveTo(s.x, s.y);
    sky.lineTo(s.x - s.vx * len, s.y - s.vy * len);
    sky.stroke();
  }
}

function drawSky(time, dt) {
  sky.clearRect(0, 0, width, height);
  drawStars(time);
  drawShootingStars(dt);
  drawFarFireworks(dt);

  const cityTop = height + EDGE - city.height + camera * height * 0.14;
  sky.drawImage(city, shake.x - EDGE, cityTop + shake.y);
  drawClouds();

  // Light from an explosion falls on the sky and the city
  if (flash.power > 0.02) {
    drawGlow(sky, softGlow[flash.color], flash.x, flash.y, Math.max(width, height) * 0.8, flash.power * 0.75);
  }
}

/* ---------- 7. Glow, sparks, smoke and paper ---------- */

// Draws a soft round light once, so it can be reused as a picture
function makeGlow(...stops) {
  const picture = document.createElement("canvas");
  picture.width = picture.height = 64;
  const ctx = picture.getContext("2d");
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [position, color] of stops) gradient.addColorStop(position, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return picture;
}

const fireGlow = makeGlow([0, "#fff8e8"], [0.24, "#f4ad1e"], [0.42, "#d9422866"], [1, "#d9422800"]);
const smokeGlow = makeGlow([0, "#9ab3c2"], [0.42, "#54728566"], [1, "#1e3a4d00"]);
const softGlow = {};
for (const color of COLOR_LIST) softGlow[color] = makeGlow([0, color], [1, `${color}00`]);

// "lighter" adds the colours together, like real light
function drawGlow(ctx, picture, x, y, size, strength = 1) {
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = strength;
  ctx.drawImage(picture, x - size, y - size, size * 2, size * 2);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

function addSpark(spark) {
  if (sparks.length > 1100) return;
  sparks.push({ life: 0.8, size: 2, gravity: 300, drag: 1.4, ...spark, age: 0 });
}

function addSmoke(puff) {
  if (smoke.length > 220) return;
  smoke.push({ life: 1.4, ...puff, age: 0 });
}

function burstSparks(x, y, color, count, power) {
  for (let i = 0; i < count; i++) {
    const speed = power * Math.sqrt(rand(0.15, 1));
    addSpark({
      x, y, color, ...fly(randomAngle(), speed),
      life: rand(0.9, 1.7), size: rand(1.4, 2.6), gravity: 130, drag: 1.7
    });
  }
}

// Bits of the paper tube flutter down after the explosion
function throwPaper(x, y) {
  paper = Array.from({ length: calm ? 14 : 54 }, () => ({
    x, y,
    vx: rand(-420, 420),
    vy: rand(-460, 180),
    width: rand(5, 11),
    height: rand(4, 8),
    angle: rand(0, 6),
    spin: rand(-7, 7),
    flip: rand(0, 6),
    color: pick(["#d94228", "#e8556a", "#fff1d2", "#f4ad1e", "#3ca082", "#8ecae6"]),
    age: 0,
    life: rand(2.6, 4.6)
  }));
}

function drawSmoke(dt) {
  smoke = keepAlive(smoke, dt);
  for (const p of smoke) {
    move(p, dt, 1.2, 0);
    const size = p.size * (1 + p.age * 2);
    fx.globalAlpha = 0.26 * (1 - p.age / p.life);
    fx.drawImage(smokeGlow, p.x - size, p.y - size, size * 2, size * 2);
  }
  fx.globalAlpha = 1;
}

function drawSparks(dt) {
  sparks = keepAlive(sparks, dt);
  fx.globalCompositeOperation = "lighter";
  fx.lineCap = "round";
  for (const p of sparks) {
    move(p, dt, p.drag, p.gravity);
    fx.globalAlpha = 1 - (p.age / p.life) ** 2;
    fx.strokeStyle = p.color;
    fx.lineWidth = p.size;
    fx.beginPath();
    fx.moveTo(p.x, p.y);
    fx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);    // a fast spark is a longer line
    fx.stroke();
  }
  fx.globalAlpha = 1;
  fx.globalCompositeOperation = "source-over";
}

function drawPaper(dt) {
  paper = keepAlive(paper, dt);
  for (const p of paper) {
    move(p, dt, 1.9, 230);
    p.x += Math.sin(p.age * 4 + p.flip) * 34 * dt;        // sway from side to side
    fx.save();
    fx.translate(p.x, p.y);
    fx.rotate(p.angle + p.spin * p.age);
    fx.scale(1, Math.cos(p.age * 9 + p.flip));            // looks like it turns over
    fx.globalAlpha = Math.min(1, (p.life - p.age) * 2);
    fx.fillStyle = p.color;
    fx.fillRect(-p.width / 2, -p.height / 2, p.width, p.height);
    fx.restore();
  }
}

// A thin ring of light opens from every big explosion
function drawRings(dt) {
  rings = keepAlive(rings, dt);
  fx.strokeStyle = COLORS.cream;
  for (const ring of rings) {
    const left = 1 - ring.age / ring.life;
    fx.globalAlpha = left ** 2 * 0.8;
    fx.lineWidth = 7 * left + 0.5;
    fx.beginPath();
    fx.arc(ring.x, ring.y, ring.size * (1 - left ** 3), 0, Math.PI * 2);
    fx.stroke();
  }
  fx.globalAlpha = 1;
}

/* ---------- 8. Glowing text: where the dots go ---------- */

const LINE_GAP = 1.12;
const getDotAmount = () => (width < 700 ? 4200 : 6500);
const getFlowerAmount = () => (width < 700 ? 780 : 1350);
const textFont = (size) => `${size}px Shrikhand, "Baloo 2", sans-serif`;

// Each line has a text, a colour and a scale. "fire" colours it from cream to orange.
function getLines(name) {
  if (name === "oldYear") return [{ text: `${YEAR - 1}`, color: "fire", scale: 1 }];
  if (name === "newYear") return [{ text: `${YEAR}`, color: "fire", scale: 1 }];

  const wide = width > height * 1.1;
  const comma = friend ? "," : "";
  const wish = wide ? [`Happy New Year${comma}`] : ["Happy", `New Year${comma}`];

  const lines = wish.map((text) => ({ text, color: COLORS.cream, scale: 1 }));
  for (const text of splitName(wide)) lines.push({ text, color: COLORS.marigold, scale: 1 });
  if (sender) lines.push({ text: `from ${sender}`, color: COLORS.cream, scale: 0.5 });
  return lines;
}

// On a phone, a long name with a space gets two lines
function splitName(wide) {
  if (!friend) return [];
  const words = friend.split(" ");
  if (wide || friend.length <= 10 || words.length === 1) return [friend];
  const half = Math.ceil(words.length / 2);
  return [words.slice(0, half).join(" "), words.slice(half).join(" ")];
}

// Finds the biggest size that fits, then puts the lines under each other
function placeLines(ctx, lines, isWish = false) {
  const totalScale = lines.reduce((sum, line) => sum + line.scale, 0);
  const biggest = isWish
    ? Math.min((height * 0.4) / totalScale, height * 0.34)
    : Math.min((height * 0.5) / totalScale, height * 0.42);
  const maxWidth = Math.min(width * 0.88, 1300);

  ctx.font = textFont(100);
  for (const line of lines) {
    const widthAtSize1 = ctx.measureText(line.text).width / 100;
    line.size = Math.min(biggest * line.scale, maxWidth / widthAtSize1);
  }

  // "from Priya" always stays smaller than the name above it
  const smallest = Math.min(...lines.map((line) => line.size));
  for (const line of lines) {
    if (line.scale < 1) line.size = clamp(line.size, 16, Math.max(16, smallest * 0.7));
  }

  const totalHeight = lines.reduce((sum, line) => sum + line.size * LINE_GAP, 0);
  const middle = height * (isWish ? (height < 480 ? 0.3 : 0.33) : (height < 480 ? 0.35 : 0.4));
  let top = Math.max(isWish ? 52 : 24, middle - totalHeight / 2);
  for (const line of lines) {
    line.top = top;
    line.height = line.size * LINE_GAP;
    top += line.height;
  }
  if (isWish) {
    root.style.setProperty("--greeting-bottom", `${Math.ceil(top + 10)}px`);
  }
}

// Writes a line on a hidden page and remembers which pixels have ink.
// The last digit of a year is a part of its own, so it can change later.
function getParts(ctx, line) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  if (w < 1 || h < 1) return [];

  ctx.font = textFont(line.size);
  const isYear = line.color === "fire";
  const texts = isYear ? [line.text.slice(0, -1), line.text.slice(-1)] : [line.text];
  let x = w / 2 - ctx.measureText(line.text).width / 2;

  return texts.map((text, i) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillText(text, x, line.top + line.height / 2);
    x += ctx.measureText(text).width;

    const pixels = ctx.getImageData(0, 0, w, h).data;
    let area = 0;
    for (let p = 3; p < pixels.length; p += 12) if (pixels[p] > 130) area += 3;
    return { line, pixels, area, isLastDigit: isYear && i === 1 };
  });
}

// Fills the ink with rows of dots (or spaced blossoms for the greeting), like a honeycomb
function getPartPoints({ line, pixels, isLastDigit }, step, asFlowers = false) {
  const points = [];
  const size = asFlowers ? clamp(step * 0.78, 3.9, 12.8) : clamp(step * 1.02, 0.9, 10);
  const top = Math.max(0, line.top - line.size * 0.3);
  const bottom = Math.min(height - 1, line.top + line.height * 1.3);
  let oddRow = false;

  for (let y = top; y < bottom; y += step * 0.93) {
    oddRow = !oddRow;
    for (let x = oddRow ? step / 2 : 0; x < width - 1; x += step * 1.07) {
      const pixel = Math.floor(y) * width + Math.floor(x);
      if (pixels[pixel * 4 + 3] <= 130) continue;     // no ink here
      const color = line.color === "fire" ? getFireColor((y - line.top) / line.height) : line.color;
      points.push({ x, y, size, color, isLastDigit });
    }
  }
  return points;
}

function getFireColor(position) {
  const heat = position + rand(-0.14, 0.14);
  if (heat < 0.38) return COLORS.cream;
  if (heat < 0.58) return COLORS.marigold;
  return COLORS.orange;
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function findTextPoints(name) {
  const w = Math.floor(width || 0);
  const h = Math.floor(height || 0);
  if (w < 1 || h < 1) return [];

  const page = document.createElement("canvas");
  page.width = w;
  page.height = h;
  const ctx = page.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  ctx.textBaseline = "middle";

  const asFlowers = name === "wish";
  const lines = getLines(name);
  placeLines(ctx, lines, asFlowers);
  const parts = lines.flatMap((line) => getParts(ctx, line));

  // Small lines get smaller dots that sit closer together, so they stay readable
  const need = parts.reduce((sum, part) => sum + part.area / part.line.size ** 1.6, 0);
  if (!need) return [];
  const amount = asFlowers ? getFlowerAmount() : getDotAmount();
  const spread = Math.sqrt(need / amount);
  if (!spread || !Number.isFinite(spread)) return [];
  return shuffle(parts.flatMap((part) => getPartPoints(part, spread * part.line.size ** 0.8, asFlowers)));
}

// Finding the points takes a moment, so it is done before the launch
let textPoints = {};
let prepareTimer;

function getTextPoints(name) {
  if (textPoints[name]?.length) return textPoints[name];
  const points = findTextPoints(name);
  if (points.length) textPoints[name] = points;
  return points;
}

function prepareTexts() {
  textPoints = {};
  clearTimeout(prepareTimer);
  if (!width || !height || width < 1 || height < 1) return;
  const names = ["oldYear", "newYear", "wish"];

  const prepareNext = () => {
    if (width < 1 || height < 1) return;
    getTextPoints(names.shift());
    if (names.length) prepareTimer = setTimeout(prepareNext, 60);
  };
  prepareTimer = setTimeout(prepareNext, 200);
}

/* ---------- 9. Glowing text: how the dots move ---------- */

// Three round shells, one inside the other, like a real firework
const SHELLS = [
  { size: 1, amount: 0.5, colors: [COLORS.cream, COLORS.marigold, COLORS.marigold] },
  { size: 0.66, amount: 0.32, colors: [COLORS.red, COLORS.orange] },
  { size: 0.34, amount: 0.18, colors: [COLORS.teal, COLORS.cream] }
];

function explodeDots(x, y) {
  dots = [];
  dotsFade = 1;
  for (const shell of SHELLS) {
    const power = smallSide() * 1.55 * shell.size;
    for (let i = 0; i < getDotAmount() * shell.amount; i++) {
      const depth = rand(-1, 1);        // a ball looks denser at its edge
      const speed = power * Math.sqrt(1 - depth * depth) * rand(0.9, 1.06);
      dots.push({
        x, y, ...fly(randomAngle(), speed),
        color: pick(shell.colors),
        size: rand(1.6, 4),
        phase: rand(0, 6),
        target: null,                   // the place in the text
        wait: 0
      });
    }
  }
}

function sendDot(dot, point, wait, isExtra = false) {
  dot.target = point;
  dot.color = point.color;
  dot.size = point.size;
  dot.wait = wait;
  dot.isExtra = isExtra;
  dot.vis = 1;
}

function writeText(name, animate = true) {
  shownText = name;
  const points = getTextPoints(name);
  if (!points.length) return;
  const isWish = name === "wish";
  dots.forEach((dot, i) => {
    const extra = isWish && i >= points.length;
    sendDot(dot, points[i % points.length], animate ? rand(0, 0.45) : 0, extra);
    if (!animate) return;
    dot.vx += rand(-190, 190);
    dot.vy += rand(-190, 120);
  });
}

// From the old year to the new one, only the last digit bursts and changes
function changeLastDigit() {
  shownText = "newYear";
  const points = getTextPoints("newYear").filter((point) => point.isLastDigit);
  if (!points.length) return { x: width / 2, y: height / 2 };
  const average = (key) => points.reduce((sum, point) => sum + point[key], 0) / points.length;
  const center = { x: average("x"), y: average("y") };

  dots.filter((dot) => dot.target?.isLastDigit).forEach((dot, i) => {
    const angle = Math.atan2(dot.y - center.y, dot.x - center.x) + rand(-0.5, 0.5);
    Object.assign(dot, fly(angle, rand(200, 1300)));
    sendDot(dot, points[i % points.length], rand(0.35, 0.75));
  });
  return center;
}

function pushFromPointer(dot, dt) {
  const dx = dot.x - pointer.x;
  const dy = dot.y - pointer.y;
  const distance = Math.hypot(dx, dy);
  if (distance > 80) return;
  const push = ((1 - distance / 80) * 5200 * dt) / (distance + 1);
  dot.vx += dx * push;
  dot.vy += dy * push;
}

function moveDots(dt) {
  const falling = state === "idle";     // after "Launch again"
  if (falling) dotsFade -= dt * 1.1;
  if (dotsFade <= 0) dots = [];

  for (const dot of dots) {
    dot.wait -= dt;
    if (dot.isExtra && dot.wait <= 0) dot.vis = Math.max(0, dot.vis - dt * 2.2);
    if (falling || !dot.target || dot.wait > 0) {
      move(dot, dt, 2.1, falling ? 700 : 70);
      continue;
    }
    // A spring pulls the dot to its place
    dot.vx += ((dot.target.x - dot.x) * 42 - dot.vx * 9) * dt;
    dot.vy += ((dot.target.y - dot.y) * 42 - dot.vy * 9) * dt;
    pushFromPointer(dot, dt);
    dot.x += dot.vx * dt;
    dot.y += dot.vy * dt;
  }

  // Embers fall from the text
  if (shownText && !calm && Math.random() < dt * 38) {
    const { x, y, color } = pick(dots);
    addSpark({
      x, y, color, vx: rand(-12, 12), vy: rand(0, 30),
      life: rand(0.8, 1.6), size: 1.6, gravity: 110, drag: 0.8
    });
  }
}

/* ---------- 10. Glowing text: drawing with WebGL ----------
   Thousands of glowing dots are slow on a normal canvas, so the
   graphics card draws them. Every dot sends 6 numbers:
   x, y, size, red, green and blue. */

const NUMBERS_PER_DOT = 7;
const TAIL = 5;             // a flying dot is drawn 5 times, each one fainter

// Runs once per particle: position, size, color and rotation angle
const VERTEX_CODE = `
  attribute vec3 dot;
  attribute vec3 color;
  attribute float angle;
  uniform vec2 screen;
  uniform float pixelRatio;
  varying vec3 dotColor;
  varying float dotAngle;

  void main() {
    gl_Position = vec4(dot.x / screen.x * 2.0 - 1.0, 1.0 - dot.y / screen.y * 2.0, 0.0, 1.0);
    gl_PointSize = dot.z * 2.0 * pixelRatio;
    dotColor = color;
    dotAngle = angle;
  }`;

// Runs for every pixel: fiery round spark during burst/year, crisp 5-petal blossom for Happy New Year
const PIXEL_CODE = `
  precision mediump float;
  varying vec3 dotColor;
  varying float dotAngle;
  uniform float fade;
  uniform float flowerMode;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;

    if (flowerMode < 0.5) {
      float core = 1.0 - smoothstep(0.5, 0.62, d);
      float glow = 0.32 * (1.0 - smoothstep(0.4, 1.0, d));
      float white = 0.35 * (1.0 - smoothstep(0.0, 0.4, d));
      float alpha = max(core, glow) * fade;
      gl_FragColor = vec4(mix(dotColor, vec3(1.0), white) * alpha, alpha);
      return;
    }

    float c = cos(dotAngle);
    float s = sin(dotAngle);
    vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    float theta = atan(rp.y, rp.x + 1e-5);

    // Rounded 5-petal flower silhouette with gentle petal crease shading
    float petalEdge = 0.57 + 0.35 * cos(5.0 * theta);
    float petals = 1.0 - smoothstep(petalEdge - 0.09, petalEdge + 0.05, d);
    float crease = 0.8 + 0.2 * smoothstep(0.0, 0.72, abs(sin(2.5 * theta)));
    float rim = smoothstep(petalEdge - 0.22, petalEdge - 0.03, d) * petals;
    float halo = 0.24 * (1.0 - smoothstep(0.45, 1.0, d));

    // Contrasting warm golden/ivory flower center stamen
    float isGold = step(dotColor.b, 0.45);
    vec3 coreColor = mix(vec3(1.0, 0.78, 0.22), vec3(1.0, 0.96, 0.82), isGold);
    vec3 petalTint = dotColor * (0.9 + 0.16 * (1.0 - smoothstep(0.0, 0.95, d))) * crease;
    petalTint = mix(petalTint, min(dotColor * 1.14 + 0.08, vec3(1.0)), rim * 0.42);

    float centerDot = 1.0 - smoothstep(0.16, 0.29, d);
    float sparkle = 1.0 - smoothstep(0.0, 0.11, d);
    vec3 rgbOut = mix(petalTint, coreColor, centerDot);
    rgbOut = mix(rgbOut, vec3(1.0, 0.99, 0.94), sparkle * 0.75);

    float alpha = max(petals, halo) * fade;
    gl_FragColor = vec4(rgbOut * alpha, alpha);
  }`;

// "#ffb52c" becomes [1, 0.71, 0.17]
const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const rgb = Object.fromEntries(COLOR_LIST.map((color) => [color, toRgb(color)]));

let uniforms;
let glReady = false;

function setupWebGL() {
  if (!gl) {
    root.classList.add("no-webgl");     // the CSS shows normal text instead
    return;
  }

  const program = gl.createProgram();
  if (!program) {
    root.classList.add("no-webgl");
    return;
  }
  const addShader = (type, code) => {
    const shader = gl.createShader(type);
    if (!shader) return false;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error("WebGL shader compile failed:", gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return false;
    }
    gl.attachShader(program, shader);
    return true;
  };
  if (!addShader(gl.VERTEX_SHADER, VERTEX_CODE) || !addShader(gl.FRAGMENT_SHADER, PIXEL_CODE)) {
    root.classList.add("no-webgl");
    return;
  }
  gl.bindAttribLocation(program, 0, "dot");
  gl.bindAttribLocation(program, 1, "color");
  gl.bindAttribLocation(program, 2, "angle");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("WebGL program link failed:", gl.getProgramInfoLog(program));
    root.classList.add("no-webgl");
    return;
  }
  gl.useProgram(program);

  uniforms = {
    screen: gl.getUniformLocation(program, "screen"),
    pixelRatio: gl.getUniformLocation(program, "pixelRatio"),
    fade: gl.getUniformLocation(program, "fade"),
    flowerMode: gl.getUniformLocation(program, "flowerMode")
  };

  const bytes = NUMBERS_PER_DOT * 4;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.enableVertexAttribArray(0);
  gl.enableVertexAttribArray(1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, bytes, 0);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, bytes, 12);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, bytes, 24);
  gl.enable(gl.BLEND);
  glReady = true;
}

let dotBuffer = new Float32Array(0);

function getDotData(time, copies, flowerMode) {
  const needed = dots.length * copies * NUMBERS_PER_DOT;
  if (dotBuffer.length < needed) dotBuffer = new Float32Array(needed);

  const shine = (((time * 0.3) % 1.5) - 0.25) * width;    // a band of light crosses the text
  let i = 0;
  let activeCount = 0;

  for (let d = 0; d < dots.length; d++) {
    const dot = dots[d];
    if (flowerMode && dot.isExtra && dot.vis <= 0.02) continue;

    const [red, green, blue] = rgb[dot.color];
    const vis = dot.isExtra ? dot.vis : 1;
    let size = dot.size * (flowerMode
      ? 0.94 + 0.08 * Math.sin(time * 2.6 + dot.phase)
      : 0.92 + 0.14 * Math.sin(time * 5 + dot.phase));
    if (shownText) size *= 1 + (flowerMode ? 0.22 : 0.4) * Math.max(0, 1 - Math.abs(dot.x - shine) / 90);
    if (dot.isExtra) size *= vis;
    const angle = dot.phase + (flowerMode ? time * 0.26 * (dot.phase > 3 ? 1 : -1) : 0);

    for (let copy = 0; copy < copies; copy++) {
      const light = (1 - copy / copies) * vis;
      dotBuffer[i++] = dot.x - dot.vx * copy * 0.014;
      dotBuffer[i++] = dot.y - dot.vy * copy * 0.014;
      dotBuffer[i++] = size * (1 - copy * 0.14);
      dotBuffer[i++] = red * light;
      dotBuffer[i++] = green * light;
      dotBuffer[i++] = blue * light;
      dotBuffer[i++] = angle;
    }
    activeCount++;
  }
  return { data: dotBuffer.subarray(0, i), count: activeCount * copies };
}

function drawDots(time) {
  if (!gl || !glReady) return;
  gl.clear(gl.COLOR_BUFFER_BIT);
  if (!dots.length) return;

  const isFlowerText = shownText === "wish";
  // Flying dots add their light together, finished flower text stays crisp
  const copies = shownText ? 1 : TAIL;
  gl.blendFunc(gl.ONE, shownText ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
  gl.uniform2f(uniforms.screen, width, height);
  gl.uniform1f(uniforms.pixelRatio, pixelRatio);
  gl.uniform1f(uniforms.fade, dotsFade);
  gl.uniform1f(uniforms.flowerMode, isFlowerText ? 1 : 0);
  const { data, count } = getDotData(time, copies, isFlowerText);
  if (!count) return;
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  gl.drawArrays(gl.POINTS, 0, count);
}

/* ---------- 11. The match ---------- */

function getMatchHead() {
  const angle = toRadians(match.angle);
  return {
    x: match.x + Math.sin(angle) * MATCH_LENGTH,
    y: match.y - Math.cos(angle) * MATCH_LENGTH
  };
}

function getMatchHeadOnScreen() {
  const head = getMatchHead();
  return toScreen(head.x, head.y);
}

function grabMatch() {
  if (state !== "idle" || match.held) return;
  match.held = true;
  root.classList.add("started", "holding");
  root.classList.remove("missed");
  sound.unlock();
}

function dropMatch() {
  if (!match.held) return;
  match.held = false;
  match.autoTime = null;
  root.classList.remove("holding");
  root.classList.toggle("missed", state === "idle");
  if (match.lit) putOutMatch();
}

// Letting go close to the fuse is enough, the match finishes the move
function releaseMatch() {
  if (!match.held || match.autoTime !== null) return;
  const hand = toDrawing(pointer.x, pointer.y);
  const distance = Math.hypot(hand.x - FUSE_TIP.x - 30, hand.y - FUSE_TIP.y - 30);
  if (distance < 80 && hand.x < FUSE_TIP.x + 85) match.autoTime = 1;
  else dropMatch();
}

function strikeMatch() {
  match.lit = true;
  $("flame").classList.add("on");
  sound.strike();
  const head = getMatchHeadOnScreen();
  for (let i = 0; i < 34; i++) {
    addSpark({
      ...head, vx: rand(-230, 230), vy: rand(-280, 90),
      color: pick([COLORS.marigold, COLORS.cream]), life: rand(0.25, 0.6), size: 1.8
    });
  }
}

function putOutMatch() {
  match.lit = false;
  $("flame").classList.remove("on");
  const head = getMatchHeadOnScreen();
  for (let i = 0; i < 9; i++) {
    addSmoke({ ...head, vx: rand(-14, 14), vy: rand(-70, -24), size: rand(5, 9), life: 1.2 });
  }
}

// Where the match wants to be, and how fast it goes there
function getMatchTarget(dt) {
  if (match.autoTime !== null) {
    // It moves by itself: first out of the box, then to the fuse
    match.autoTime += dt;
    if (match.autoTime < 0.55) return { x: MATCH_HOME.x, y: 380, angle: -20, speed: 7 };
    return { x: FUSE_TIP.x + 57, y: FUSE_TIP.y + 48, angle: -55, speed: 7 };
  }
  if (match.held) return { ...toDrawing(pointer.x, pointer.y), angle: -55, speed: 20 };
  return { ...MATCH_HOME, speed: 8 };
}

function moveMatch(dt) {
  const target = getMatchTarget(dt);
  const follow = 1 - Math.exp(-target.speed * dt);
  const oldX = match.x;
  match.x = mix(match.x, target.x, follow);
  match.y = mix(match.y, target.y, follow);
  match.angle = mix(match.angle, target.angle, 1 - Math.exp(-9 * dt));

  // The flame leans back when the match moves
  const wind = clamp((oldX - match.x) / dt / 9, -48, 48);
  match.lean = mix(match.lean, wind, 0.18);

  const fromHome = Math.hypot(match.x - MATCH_HOME.x, match.y - MATCH_HOME.y);
  if (match.held && !match.lit && fromHome > 24) strikeMatch();
  if (match.lit && touchesFuse()) lightFuse();
  drawMatch(fromHome);
}

function touchesFuse() {
  const head = getMatchHead();
  const distanceTo = (y) => Math.hypot(head.x - FUSE_TIP.x, y - FUSE_TIP.y);
  return Math.min(distanceTo(head.y), distanceTo(head.y - 24)) < 24;    // the head or the flame
}

function drawMatch(fromHome) {
  // Inside the box the lower half is hidden
  const inBox = !match.held && fromHome < 14;
  $("matchClip").setAttribute("clip-path", inBox ? "url(#aboveBox)" : "none");
  $("matchBody").setAttribute("transform", `translate(${match.x} ${match.y}) rotate(${match.angle})`);
  if (!match.lit) return;

  const head = getMatchHead();
  $("flame").setAttribute("transform", `translate(${head.x} ${head.y}) rotate(${match.lean})`);
  const light = toScreen(head.x, head.y - 14);
  drawGlow(fx, softGlow[COLORS.marigold], light.x, light.y, 90 * view.scale + rand(-4, 4), 0.3);
}

/* ---------- 12. The show ---------- */

// Runs on every frame, depending on the state
const scenes = {
  burning: burnFuse,
  flying: flyRocket,
  floating: floatRocket,
  burst: playSkyShow,
  done: playSmallFireworks
};

function lightFuse() {
  setState("burning");
  match.burnt = true;
  $("match").classList.add("burnt");
  dropMatch();
  sound.hiss(TIME.fuse + TIME.shudder);
}

function burnFuse() {
  const burnt = Math.min(1, clock / TIME.fuse) ** 1.25;
  const left = FUSE_LENGTH * (1 - burnt);
  $("fuseLeft").setAttribute("stroke-dasharray", `${left} ${FUSE_LENGTH + 20}`);

  const spot = fusePath.getPointAtLength(left);
  const { x, y } = toScreen(spot.x, spot.y);
  for (let i = 0; i < 4; i++) {
    addSpark({
      x, y, vx: rand(-170, 170), vy: rand(-210, 90),
      color: pick([COLORS.marigold, COLORS.cream, COLORS.orange]),
      life: rand(0.15, 0.45), size: rand(1, 2.2), gravity: 420
    });
  }
  if (Math.random() < 0.3) addSmoke({ x, y, vx: rand(-8, 8), vy: rand(-50, -20), size: 6 });
  drawGlow(fx, fireGlow, x, y, rand(38, 54));
  drawGlow(fx, softGlow[COLORS.orange], x, y, 210 * view.scale + rand(-12, 12), 0.26);

  if (burnt === 1) {
    setState("flying");
    Object.assign(rocket, toScreen(ROCKET_HOME.x, ROCKET_HOME.y));
    root.classList.add("launching");
    sound.zipper(TIME.shudder + TIME.flight);
  }
}

function flyRocket() {
  const t = clamp((clock - TIME.shudder) / TIME.flight, 0, 1);
  const start = toScreen(ROCKET_HOME.x, ROCKET_HOME.y);
  const oldX = rocket.x;
  const oldCamera = camera;

  // The camera follows the rocket, so everything else moves down
  camera = ease(t);
  const drop = (camera - oldCamera) * height * 1.15;
  for (const p of [...sparks, ...smoke]) p.y += drop;

  rocket.x = mix(start.x, width / 2, ease(t)) + Math.sin(t * 16) * 7 * t;
  rocket.y = mix(start.y, height * 0.4, t ** 1.7);
  rocket.scale = mix(1, 0.42, t ** 1.4);
  if (t === 0) rocket.x += rand(-1.6, 1.6);
  else rocket.angle = mix(rocket.angle, clamp((rocket.x - oldX) * 2.4, -24, 24), 0.2);

  drawRocket();
  addRocketFire();
  shake.power = Math.max(shake.power, 2.2);

  if (t === 1) {
    setState("floating");
    root.classList.remove("launching");
  }
}

function addRocketFire() {
  const size = view.scale * rocket.scale;
  const angle = toRadians(rocket.angle);
  const x = rocket.x - Math.sin(angle) * 8 * size;
  const y = rocket.y + Math.cos(angle) * 8 * size;

  for (let i = 0; i < 9; i++) {
    addSpark({
      x: x + rand(-8, 8) * size, y, vx: rand(-90, 90), vy: rand(180, 620),
      color: pick([COLORS.cream, COLORS.marigold, COLORS.orange]),
      life: rand(0.2, 0.7), size: rand(1.6, 3.6)
    });
  }
  addSmoke({ x, y: y + 10, vx: rand(-60, 60), vy: rand(20, 120), size: 13 * size });
  drawGlow(fx, softGlow[COLORS.orange], x, y, 330 * size + rand(-16, 16), 0.4);
  drawGlow(fx, fireGlow, x, y + 12 * size, 74 * size + rand(-10, 10));

  // At the start, smoke also rolls over the terrace
  if (clock > 0.75) return;
  const floor = toScreen(ROCKET_HOME.x, FLOOR + groundShift());
  for (const side of [-1, 1]) {
    addSmoke({
      ...floor, vx: side * rand(90, 420), vy: rand(-34, 4),
      size: rand(14, 26) * view.scale, life: 1.9
    });
  }
}

// The fire is out and the rocket floats for a moment
function floatRocket(dt) {
  rocket.y -= 26 * dt;
  rocket.angle += 34 * dt;
  drawRocket();
  if (clock > TIME.pause) explode();
}

function drawRocket() {
  const { x, y } = toDrawing(rocket.x, rocket.y);
  $("rocket").setAttribute("transform", `translate(${x} ${y}) rotate(${rocket.angle}) scale(${rocket.scale})`);
}

function explode() {
  const { x, y } = rocket;
  setState("burst");
  nextStep = 0;
  $("rocket").style.display = "none";

  explodeDots(x, y);
  throwPaper(x, y);
  burstSparks(x, y, COLORS.cream, 120, smallSide() * 1.9);
  burstSparks(x, y, COLORS.marigold, 120, smallSide() * 1.4);
  addBang(x, y, smallSide() * 0.75, COLORS.marigold, 1);
}

// The ring, light, shake and sound of an explosion
function addBang(x, y, ringSize, color, power) {
  if (rings.length < 24) rings.push({ x, y, size: ringSize, age: 0, life: 0.55 });
  Object.assign(flash, { x, y, color, power: calm ? power * 0.3 : power });
  shake.power = power * 20;
  sound.whooshAndBoom(power);
  if (power >= 0.6) sound.salute(power);
}

// The sky show, step by step
const skyShow = [
  { wait: TIME.explosion, run: () => writeText("oldYear") },
  { wait: TIME.oldYear, run: showNewYear },
  { wait: TIME.newYear, run: showWish },
  { wait: TIME.wish, run: showWishActions }
];

function playSkyShow() {
  if (!shownText && flash.power > 0.05) {
    drawGlow(fx, fireGlow, flash.x, flash.y, smallSide() * 0.55 * flash.power, flash.power);
  }

  const step = skyShow[nextStep];
  if (clock < step.wait) return;
  clock = 0;
  nextStep++;
  step.run();
}

function showNewYear() {
  const { x, y } = changeLastDigit();
  burstSparks(x, y, COLORS.marigold, 90, smallSide());
  burstSparks(x, y, COLORS.cream, 60, smallSide() * 0.8);
  addBang(x, y, height * 0.3, COLORS.orange, 0.65);
  $("announce").textContent = YEAR;
}

function showWish() {
  writeText("wish");
  sound.melody();
  sound.fireworksMuted = true;
  sound.stopFireworksAtmo();
  const baseText = getLines("wish").map((line) => line.text).join(" ");
  const skyWish = $("skyWish");
  if (activeWish) {
    skyWish.textContent = `“${activeWish}”`;
    skyWish.classList.add("show");
    $("announce").textContent = `${baseText} — ${activeWish}`;
  } else {
    skyWish.textContent = "";
    skyWish.classList.remove("show");
    $("announce").textContent = baseText;
  }
}

function showWishActions() {
  setState("done");
  const actions = $("wishActions");
  actions.inert = false;
  actions.classList.add("show");
  $("writeWishBtn").setAttribute("aria-expanded", "false");
}

function openShareCard() {
  const actions = $("wishActions");
  actions.classList.remove("show");
  actions.inert = true;
  syncVisualViewport();
  flowerGarden.start();
  const card = $("share");
  card.inert = false;
  root.style.setProperty("--board-h", `${card.offsetHeight}px`);
  root.classList.add("board-open");
  card.classList.add("show");
  $("writeWishBtn").setAttribute("aria-expanded", "true");
  if (!matchMedia("(pointer: coarse)").matches) {
    requestAnimationFrame(() => $("friend").focus({ preventScroll: true }));
  }
}

function closeShareCard() {
  const card = $("share");
  card.classList.remove("show");
  card.inert = true;
  root.classList.remove("board-open");
  flowerGarden.stop();
  $("writeWishBtn").setAttribute("aria-expanded", "false");
  if (state === "done") {
    const actions = $("wishActions");
    actions.inert = false;
    actions.classList.add("show");
  }
}

function playSmallFireworks() {
  if (clock < nextFirework) return;
  clock = 0;
  nextFirework = rand(1.6, 3.2);
  const x = pick([rand(0.06, 0.24), rand(0.76, 0.94)]) * width;
  addSmallFirework(x, rand(0.1, 0.55) * height);
}

function addSmallFirework(x, y) {
  const color = pick(COLOR_LIST);
  burstSparks(x, y, color, calm ? 26 : 70, smallSide() * rand(0.45, 0.75));
  burstSparks(x, y, COLORS.cream, 14, 120);
  Object.assign(flash, { x, y, color, power: calm ? 0.1 : 0.3 });
  sound.whooshAndBoom(0.22);
  sound.crackle(0.26, 0.12);
}

function resetShow() {
  setState("idle");
  shownText = null;
  activeWish = $("wishMsg").value.replace(/\s+/g, " ").trim() || initialWish;
  Object.assign(match, MATCH_HOME, { burnt: false });
  Object.assign(rocket, { angle: 0, scale: 1 });
  $("rocket").style.display = "";
  $("match").classList.remove("burnt");
  $("fuseLeft").removeAttribute("stroke-dasharray");
  $("skyWish").classList.remove("show");
  $("wishActions").classList.remove("show");
  $("wishActions").inert = true;
  $("writeWishBtn").setAttribute("aria-expanded", "false");
  $("share").classList.remove("show");
  $("share").inert = true;
  flowerGarden.stop();
  $("announce").textContent = "";
  root.classList.remove("started", "missed", "board-open");
  sound.stopMelody();
  sound.stopFireworksAtmo();
  sound.fireworksMuted = false;
}

/* ---------- 13. Animation loop ---------- */

let lastTime = 0;

function moveCamera(dt) {
  if (state !== "idle" || camera === 0) return;
  camera = camera < 0.002 ? 0 : camera * Math.exp(-4.5 * dt);   // back to the terrace
}

function moveGround() {
  const shift = groundShift();
  for (const part of groundParts) part.setAttribute("transform", `translate(0 ${shift})`);
  if (state === "idle") {
    $("rocket").setAttribute("transform", `translate(${ROCKET_HOME.x} ${ROCKET_HOME.y + shift})`);
  }
}

function shakeScreen(dt) {
  const power = calm || shake.power < 0.3 ? 0 : shake.power * Math.exp(-5 * dt);
  shake = { power, x: rand(-power, power), y: rand(-power, power) };
  const transform = power ? `translate(${shake.x}px, ${shake.y}px)` : "";
  for (const id of ["scene", "fx", "text"]) $(id).style.transform = transform;
}

function animate(now) {
  const dt = clamp((now - lastTime) / 1000, 0.001, 0.05);   // seconds since the last frame
  const time = now / 1000;
  lastTime = now;
  if (!width || !height || width < 1 || height < 1) {
    requestAnimationFrame(animate);
    return;
  }
  const oldCamera = camera;
  clock += dt;
  fx.clearRect(0, 0, width, height);

  moveCamera(dt);
  if (camera < 1) moveMatch(dt);
  scenes[state]?.(dt);
  moveGround();
  cameraSpeed = (camera - oldCamera) / dt;

  wakeCity(dt);
  drawSky(time, dt);
  drawSmoke(dt);
  drawSparks(dt);
  drawPaper(dt);
  drawRings(dt);
  moveDots(dt);
  drawDots(time);

  flash.power *= Math.exp(-2.6 * dt);
  shakeScreen(dt);
  requestAnimationFrame(animate);
}

/* ---------- 14. Sound (made in code, no audio files) ---------- */

const NOTES = { C: 523.25, D: 587.33, F: 698.46, G: 783.99, A: 880, highC: 1046.5, highD: 1174.66 };

// "Auld Lang Syne", an old New Year song: [note, beats]
const SONG = [
  ["C", 1], ["F", 1.5], ["F", 0.5], ["F", 1], ["A", 1],
  ["G", 1.5], ["F", 0.5], ["G", 1], ["A", 1],
  ["F", 1.5], ["F", 0.5], ["A", 1], ["highC", 1], ["highD", 3],
  ["highD", 1], ["highC", 1.5], ["A", 0.5], ["A", 1], ["F", 1],
  ["G", 1.5], ["F", 0.5], ["G", 1], ["A", 1],
  ["F", 1.5], ["D", 0.5], ["D", 1], ["C", 1], ["F", 3]
];

const sound = {
  ctx: null,
  on: true,
  tabHidden: false,
  fireworksMuted: false,

  // Browsers only allow sound after a click or a touch
  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.output = this.ctx.createGain();
      this.output.connect(this.ctx.destination);
      this.setVolume();

      // Two seconds of random noise, used for fire and explosions
      const length = this.ctx.sampleRate * 2;
      this.noiseData = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseData.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = rand(-1, 1);
    }
    if (!this.tabHidden && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
  },

  setVolume() {
    if (this.ctx) this.output.gain.value = this.on && !this.tabHidden ? 0.7 : 0;
  },

  setTabHidden(hidden) {
    this.tabHidden = hidden;
    if (!this.ctx) return;
    this.setVolume();
    if (hidden) {
      if (this.ctx.state === "running") this.ctx.suspend().catch(() => {});
    } else if (this.on && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  },

  // Gets loud quickly, then fades out
  makeFade({ start, volume, attack = 0.01, time, output = this.output }) {
    const node = this.ctx.createGain();
    node.gain.setValueAtTime(0.0001, start);
    node.gain.exponentialRampToValueAtTime(volume, start + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, start + time);
    node.connect(output);
    return node;
  },

  noise({ type, from, to = from, delay = 0, time, ...options }) {
    if (!this.ctx || !this.on) return;
    if (this.activeNoise === undefined) this.activeNoise = 0;
    if (this.activeNoise >= 48) return;
    this.activeNoise++;
    const start = this.ctx.currentTime + delay;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseData;
    source.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(Math.max(20, from), start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + time);

    const fade = this.makeFade({ start, time, ...options });
    source.connect(filter).connect(fade);
    source.onended = () => {
      this.activeNoise = Math.max(0, this.activeNoise - 1);
      source.disconnect();
      filter.disconnect();
      fade.disconnect();
    };
    source.start(start, Math.random());
    source.stop(start + time);
  },

  tone({ from, to = from, delay = 0, time, ...options }) {
    if (!this.ctx) return;
    const start = this.ctx.currentTime + delay;
    const wave = this.ctx.createOscillator();
    wave.frequency.setValueAtTime(from, start);
    wave.frequency.exponentialRampToValueAtTime(to, start + time);
    wave.connect(this.makeFade({ start, time, ...options }));
    wave.start(start);
    wave.stop(start + time);
  },

  strike() {
    this.noise({ type: "bandpass", from: 2400, to: 5200, volume: 0.5, time: 0.45, attack: 0.03 });
  },

  hiss(time) {
    this.noise({ type: "highpass", from: 4200, to: 6500, volume: 0.13, time, attack: 0.2 });
  },

  // Real pyrotechnic Zipper: rising rocket whoosh with tight ascending whistle & spark trail
  zipper(time) {
    if (this.fireworksMuted) return;
    this.noise({ type: "lowpass", from: 480, to: 2900, volume: 0.62, time, attack: 0.22 });
    this.tone({ from: 460, to: 2450, volume: 0.08, time, attack: 0.45 });
    const pops = Math.max(4, Math.floor(time * 9));
    for (let i = 0; i < pops; i++) {
      this.noise({
        type: "highpass",
        from: rand(2800, 4800),
        volume: rand(0.03, 0.09),
        time: 0.045,
        delay: rand(0.08, Math.max(0.15, time - 0.1))
      });
    }
  },

  // Real pyrotechnic Crackle: crisp cascading spark clusters after a shell opens
  crackle(power = 0.6, startDelay = 0.32) {
    if (!this.on || this.fireworksMuted) return;
    const scale = width < 700 || calm ? 16 : 24;
    const count = Math.round(scale * power);
    for (let i = 0; i < count; i++) {
      this.noise({
        type: "highpass",
        from: rand(2600, 5400),
        volume: rand(0.04, 0.16) * Math.min(1.2, power + 0.35),
        time: rand(0.035, 0.075),
        delay: startDelay + rand(0, 1.35)
      });
    }
  },

  // Real pyrotechnic Salute: sharp high-impact report crack with brief concussive tail
  salute(power = 0.8) {
    if (this.fireworksMuted) return;
    this.noise({ type: "bandpass", from: 1900, to: 420, volume: 0.55 * power, time: 0.22, attack: 0.004 });
    this.tone({ from: 210, to: 52, volume: 0.42 * power, time: 0.26, attack: 0.004 });
  },

  // Cinematic Whoosh & Boom: sweeping air rush into deep bass boom, echo and crackle
  whooshAndBoom(power) {
    if (this.fireworksMuted) return;
    this.noise({ type: "bandpass", from: 420, to: 1450, volume: 0.22 * power, time: 0.14, attack: 0.02 });
    this.tone({ from: 135, to: 32, volume: 0.92 * power, time: 1.15 });
    this.noise({ type: "lowpass", from: 1500, to: 105, volume: 0.9 * power, time: 1.5 });
    // Rolling sky echo
    this.noise({ type: "lowpass", from: 500, to: 80, volume: 0.3 * power, time: 1.65, delay: 0.42, attack: 0.06 });
    this.crackle(power, 0.35);
  },

  // Ambient Fireworks Atmo: gentle distant sky rumbles & soft crackles while the greeting shines
  fireworksAtmo() {
    if (!this.ctx || this.fireworksMuted) return;
    this.stopFireworksAtmo();
    this.atmo = this.ctx.createGain();
    this.atmo.gain.value = 0.45;
    this.atmo.connect(this.output);

    const pulse = () => {
      if (!this.atmo || !this.ctx) return;
      if (this.on) {
        this.noise({ type: "lowpass", from: 420, to: 75, volume: rand(0.08, 0.18), time: rand(1.1, 1.9), attack: 0.08, output: this.atmo });
        if (Math.random() < 0.7) {
          this.noise({ type: "highpass", from: rand(3000, 4800), volume: rand(0.02, 0.05), time: 0.06, delay: rand(0.15, 0.65), output: this.atmo });
        }
      }
      this.atmoTimer = setTimeout(pulse, rand(1800, 3400));
    };
    this.atmoTimer = setTimeout(pulse, 900);
  },

  stopFireworksAtmo() {
    clearTimeout(this.atmoTimer);
    this.atmoTimer = null;
    if (!this.atmo || !this.ctx) return;
    this.atmo.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.35);
    this.atmo = null;
  },

  melody() {
    if (!this.ctx || this.melodyLooping) return;
    this.melodyLooping = true;
    this.music = this.ctx.createGain();
    this.music.connect(this.output);

    const playLoop = () => {
      if (!this.melodyLooping || !this.ctx || !this.music) return;
      let delay = 0.5;
      for (const [note, beats] of SONG) {
        const from = NOTES[note];
        this.tone({ from, volume: 0.13, time: 1.6, delay, output: this.music });
        this.tone({ from: from * 3, volume: 0.025, time: 0.5, delay, output: this.music });   // music box sparkle
        delay += beats * 0.44;
      }
      this.melodyTimer = setTimeout(playLoop, Math.max(1000, (delay + 0.6) * 1000));
    };
    playLoop();
  },

  stopMelody() {
    this.melodyLooping = false;
    clearTimeout(this.melodyTimer);
    this.melodyTimer = null;
    if (!this.music || !this.ctx) return;
    this.music.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.3);
    this.music = null;
  },

  // Crisp tactile mechanical keyboard switch thock
  keyClick(heavy = false) {
    this.unlock();
    if (!this.ctx || !this.on) return;
    this.noise({ type: "bandpass", from: heavy ? 900 : 1900, to: heavy ? 280 : 600, volume: heavy ? 0.42 : 0.25, time: 0.08, attack: 0.004 });
    this.tone({ from: heavy ? 190 : 280, to: heavy ? 68 : 110, volume: heavy ? 0.32 : 0.16, time: 0.075, attack: 0.003 });
  },

  // Warm shimmering chord when pressing Enter to launch into 2027
  enterChime() {
    this.unlock();
    if (!this.ctx || !this.on) return;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, i) => {
      this.tone({ from: freq, volume: 0.11 - i * 0.014, time: 1.4, delay: i * 0.055, attack: 0.025 });
    });
  },

  // Subtle gold ping when the passcode 2027 is completed
  codeReady() {
    this.unlock();
    if (!this.ctx || !this.on) return;
    this.tone({ from: 783.99, volume: 0.075, time: 0.3, attack: 0.01 });
    this.tone({ from: 1046.5, volume: 0.065, time: 0.42, delay: 0.07, attack: 0.01 });
  },

  // Low muted mechanical bump when Enter is pressed without the right code
  keyError() {
    this.unlock();
    if (!this.ctx || !this.on) return;
    this.tone({ from: 155, to: 88, volume: 0.24, time: 0.18, attack: 0.008 });
    this.tone({ from: 120, to: 72, volume: 0.18, time: 0.2, delay: 0.09, attack: 0.008 });
  }
};

/* ---------- 15. Mouse, touch and keyboard ---------- */

function savePointer(event) {
  pointer.x = event.clientX;
  pointer.y = event.clientY;
}

$("match").addEventListener("pointerdown", (event) => {
  event.preventDefault();
  savePointer(event);
  grabMatch();
});

$("match").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  grabMatch();
  if (match.held) match.autoTime = 0;
});

addEventListener("pointermove", savePointer);
addEventListener("pointercancel", dropMatch);
addEventListener("pointerup", (event) => {
  savePointer(event);
  sound.unlock();
  releaseMatch();
  if (event.pointerType === "touch") pointer.x = pointer.y = -999;    // the finger is gone
});

// After the wish, a tap in the sky adds a firework
addEventListener("pointerdown", (event) => {
  if (state !== "done" || event.target.closest(".share, .flower-backdrop, .wish-actions, .sound, .fw-flower, .entry-gate")) return;
  addSmallFirework(event.clientX, event.clientY);
});

const fwFlower = $("fwFlower");
if (fwFlower) {
  fwFlower.addEventListener("pointerdown", () => {
    sound.unlock();
    const rect = fwFlower.getBoundingClientRect();
    const cx = rect.left + Math.min(rect.width, rect.height) / 2;
    const cy = rect.top + rect.height / 2;
    burstSparks(cx, cy, COLORS.orange, calm ? 18 : 42, 160);
    burstSparks(cx, cy, COLORS.marigold, calm ? 12 : 24, 125);
    burstSparks(cx, cy, COLORS.cream, calm ? 10 : 20, 95);
    if (rings.length < 24) rings.push({ x: cx, y: cy, size: 68, age: 0, life: 0.45 });
  });
}

$("soundBtn").addEventListener("click", () => {
  sound.on = !sound.on;
  if (sound.on) sound.unlock();
  sound.setVolume();
  $("soundBtn").setAttribute("aria-pressed", sound.on);
});

document.addEventListener("visibilitychange", () => {
  sound.setTabHidden(document.hidden);
});

/* ---------- 16. Wish Board ---------- */

// Phones open their own share menu, computers copy the link
const canShare = Boolean(navigator.share) && matchMedia("(pointer: coarse)").matches;
const shareLabel = canShare ? "Share link" : "Copy link";
$("shareBtn").textContent = shareLabel;

const wishChips = [...document.querySelectorAll(".wish-chip")];

function syncWishChips() {
  const current = $("wishMsg").value.trim();
  for (const chip of wishChips) {
    chip.classList.toggle("active", chip.dataset.wish === current);
  }
}

$("wishMsg").addEventListener("input", () => {
  updateWishCount();
  syncWishChips();
  const text = $("wishMsg").value.replace(/\s+/g, " ").trim();
  activeWish = text || initialWish;
  const skyWish = $("skyWish");
  if (shownText === "wish") {
    if (activeWish) {
      skyWish.textContent = `“${activeWish}”`;
      skyWish.classList.add("show");
    } else {
      skyWish.classList.remove("show");
    }
  }
});

for (const chip of wishChips) {
  chip.addEventListener("click", () => {
    const text = chip.dataset.wish || "";
    $("wishMsg").value = text;
    activeWish = text;
    updateWishCount();
    syncWishChips();
    const skyWish = $("skyWish");
    if (shownText === "wish" && text) {
      skyWish.textContent = `“${text}”`;
      skyWish.classList.add("show");
    }
  });
}

function makeLink() {
  const link = new URL(location.href);
  const to = $("friend").value.trim();
  const from = $("sender").value.trim();
  const wish = $("wishMsg").value.replace(/\s+/g, " ").trim();
  link.search = "";
  link.hash = "";
  if (to) link.searchParams.set("name", to);
  if (from) link.searchParams.set("from", from);
  if (wish) link.searchParams.set("wish", wish);
  return link.href;
}

let shareBtnTimer;
async function copyLink(url) {
  clearTimeout(shareBtnTimer);
  try {
    await navigator.clipboard.writeText(url);
    $("shareBtn").textContent = "Link copied";
    shareBtnTimer = setTimeout(() => ($("shareBtn").textContent = shareLabel), 2200);
  } catch {
    const received = $("wishReceived");
    received.textContent = `Copy this link: ${url}`;
    received.hidden = false;
    $("shareBtn").textContent = "Copy manually";
    shareBtnTimer = setTimeout(() => ($("shareBtn").textContent = shareLabel), 2600);
  }
}

$("share").addEventListener("submit", (event) => {
  event.preventDefault();
  const url = makeLink();
  if (canShare) navigator.share({ title: "A New Year rocket & wish for you", url }).catch(() => {});
  else copyLink(url);
});

/* ---------- 16b. Full-screen Blooming Flower Backdrop ---------- */

const flowerGarden = (() => {
  const canvas = $("flowerBackdrop");
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) {
    return { start() {}, stop() {}, resize() {} };
  }

  const PALETTES = [
    // Velvet crimson-blush rose
    { outer: "#a81838", mid: "#e83c5e", inner: "#ff9ab0", core: "#ffe8a3", rim: "rgba(255,214,224,0.45)", petals: 6 },
    // Warm marigold blossom
    { outer: "#c86d0a", mid: "#f4ad1e", inner: "#ffe08a", core: "#fff7dc", rim: "rgba(255,244,200,0.48)", petals: 7 },
    // Soft blush camellia
    { outer: "#c94662", mid: "#f4889e", inner: "#ffd6df", core: "#ffd36e", rim: "rgba(255,240,244,0.52)", petals: 5 },
    // Warm cream lotus
    { outer: "#b88d56", mid: "#f0d4a4", inner: "#fff4de", core: "#f4ad1e", rim: "rgba(255,250,235,0.55)", petals: 8 },
    // Deep plum-rose peony
    { outer: "#7c1c46", mid: "#c83b6e", inner: "#ff88ab", core: "#ffd97d", rim: "rgba(255,204,222,0.42)", petals: 6 }
  ];

  let w = 0, h = 0, dpr = 1;
  let blooms = [];
  let petals = [];
  let motes = [];
  let rafId = 0;
  let running = false;
  let openTime = 0;
  let fadeTimer = 0;
  let lastFrame = 0;

  function seedLayout() {
    w = Math.max(1, window.innerWidth);
    h = Math.max(1, window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Build a dense, organic full-viewport tapestry of flowers (heavier around borders & scattered everywhere)
    const minSide = Math.min(w, h);
    const cols = w < 520 ? 4 : w < 900 ? 6 : 8;
    const rows = h < 520 ? 3 : h < 820 ? 5 : 6;
    const cellW = w / cols;
    const cellH = h / rows;

    blooms = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Jittered grid so the entire background feels lush and evenly covered
        const cx = (c + rand(0.16, 0.84)) * cellW;
        const cy = (r + rand(0.16, 0.84)) * cellH;
        const edgeBoost = (c === 0 || c === cols - 1 || r === 0 || r === rows - 1) ? 1.18 : 0.9;
        const baseR = clamp(minSide * rand(0.068, 0.125) * edgeBoost, 24, 92);
        blooms.push({
          x: cx,
          y: cy,
          r: baseR,
          pal: PALETTES[Math.floor(Math.random() * PALETTES.length)],
          rot: rand(0, Math.PI * 2),
          swayAmp: rand(0.04, 0.11),
          swaySpeed: rand(0.45, 0.95),
          phase: rand(0, Math.PI * 2),
          delay: rand(0, 0.42),
          leaves: Math.random() > 0.28 ? (Math.random() > 0.5 ? 2 : 3) : 1,
          leafAngle: rand(0, Math.PI * 2),
          alpha: rand(0.46, 0.82)
        });
      }
    }

    // Extra corner hero blossoms for a rich botanical frame
    const corners = [
      { x: w * 0.04, y: h * 0.08 }, { x: w * 0.96, y: h * 0.1 },
      { x: w * 0.05, y: h * 0.9 }, { x: w * 0.95, y: h * 0.88 },
      { x: w * 0.5, y: h * 0.04 }, { x: w * 0.24, y: h * 0.94 }, { x: w * 0.76, y: h * 0.94 }
    ];
    for (const pt of corners) {
      blooms.push({
        x: pt.x + rand(-18, 18),
        y: pt.y + rand(-18, 18),
        r: clamp(minSide * rand(0.11, 0.17), 44, 122),
        pal: PALETTES[Math.floor(Math.random() * PALETTES.length)],
        rot: rand(0, Math.PI * 2),
        swayAmp: rand(0.03, 0.08),
        swaySpeed: rand(0.38, 0.72),
        phase: rand(0, Math.PI * 2),
        delay: rand(0, 0.25),
        leaves: 3,
        leafAngle: rand(0, Math.PI * 2),
        alpha: rand(0.65, 0.9)
      });
    }

    // Sort smaller background blossoms first, lush foreground blooms on top
    blooms.sort((a, b) => a.r - b.r);

    // Floating falling flower petals
    const petalCount = w < 520 ? 22 : 38;
    petals = Array.from({ length: petalCount }, () => ({
      x: rand(0, w),
      y: rand(0, h),
      len: rand(7, 15),
      wid: rand(4, 8.5),
      vy: rand(16, 36),
      vx: rand(-10, 12),
      rot: rand(0, Math.PI * 2),
      vr: rand(-1.2, 1.2),
      sway: rand(0, Math.PI * 2),
      color: pick(["#ff9ab0", "#ffd6df", "#ffd97d", "#f4889e", "#fff1d2", "#f4ad1e"]),
      alpha: rand(0.35, 0.78)
    }));

    // Soft golden pollen bokeh motes
    const moteCount = w < 520 ? 24 : 44;
    motes = Array.from({ length: moteCount }, () => ({
      x: rand(0, w),
      y: rand(0, h),
      r: rand(1.4, 3.6),
      vy: rand(-8, -22),
      phase: rand(0, Math.PI * 2),
      color: pick(["#fff4d6", "#ffd97d", "#ffb8c8"])
    }));
  }

  function drawLeaf(r, angle) {
    ctx.save();
    ctx.rotate(angle);
    const g = ctx.createLinearGradient(0, 0, r * 1.15, 0);
    g.addColorStop(0, "rgba(23, 77, 58, 0.85)");
    g.addColorStop(0.6, "rgba(43, 133, 101, 0.78)");
    g.addColorStop(1, "rgba(92, 201, 157, 0.55)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(r * 0.42, -r * 0.4, r * 0.92, -r * 0.28, r * 1.28, 0);
    ctx.bezierCurveTo(r * 0.92, r * 0.28, r * 0.42, r * 0.4, 0, 0);
    ctx.fill();
    ctx.restore();
  }

  function drawBloom(b, t, scaleEase) {
    if (scaleEase <= 0.005) return;
    const sway = Math.sin(t * b.swaySpeed + b.phase) * b.swayAmp;
    const breathe = 1 + Math.sin(t * b.swaySpeed * 0.8 + b.phase) * 0.035;
    const s = scaleEase * breathe;

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(s, s);
    ctx.globalAlpha = b.alpha * Math.min(1, scaleEase * 1.2);

    // Emerald leaves behind bloom
    for (let i = 0; i < b.leaves; i++) {
      drawLeaf(b.r * 0.98, b.leafAngle + (i * Math.PI * 2) / b.leaves + sway * 0.6);
    }

    ctx.rotate(b.rot + sway);

    // Soft outer glow halo behind the blossom
    const halo = ctx.createRadialGradient(0, 0, b.r * 0.1, 0, 0, b.r * 1.12);
    halo.addColorStop(0, b.pal.inner + "30");
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, b.r * 1.12, 0, Math.PI * 2);
    ctx.fill();

    // Outer lush petals
    const n = b.pal.petals;
    const outerGrad = ctx.createRadialGradient(0, -b.r * 0.12, b.r * 0.08, 0, 0, b.r);
    outerGrad.addColorStop(0, b.pal.mid);
    outerGrad.addColorStop(1, b.pal.outer);
    ctx.fillStyle = outerGrad;
    for (let i = 0; i < n; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / n);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-b.r * 0.44, -b.r * 0.34, -b.r * 0.48, -b.r * 0.92, 0, -b.r);
      ctx.bezierCurveTo(b.r * 0.48, -b.r * 0.92, b.r * 0.44, -b.r * 0.34, 0, 0);
      ctx.fill();
      ctx.restore();
    }

    // Middle cupped petals offset halfway
    const midR = b.r * 0.68;
    const midGrad = ctx.createRadialGradient(0, -midR * 0.1, midR * 0.05, 0, 0, midR);
    midGrad.addColorStop(0, b.pal.inner);
    midGrad.addColorStop(1, b.pal.mid);
    ctx.fillStyle = midGrad;
    ctx.strokeStyle = b.pal.rim;
    ctx.lineWidth = 0.7;
    for (let i = 0; i < n; i++) {
      ctx.save();
      ctx.rotate(((i + 0.5) * Math.PI * 2) / n);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-midR * 0.42, -midR * 0.32, -midR * 0.44, -midR * 0.88, 0, -midR);
      ctx.bezierCurveTo(midR * 0.44, -midR * 0.88, midR * 0.42, -midR * 0.32, 0, 0);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Glowing flower core & stamen dots
    const coreR = b.r * 0.22;
    const coreGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, coreR);
    coreGrad.addColorStop(0, "#fffdf5");
    coreGrad.addColorStop(0.55, b.pal.core);
    coreGrad.addColorStop(1, b.pal.mid + "00");
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(255, 248, 220, 0.9)";
    const dots = 6;
    for (let i = 0; i < dots; i++) {
      const a = (i * Math.PI * 2) / dots;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * coreR * 0.52, Math.sin(a) * coreR * 0.52, Math.max(1.2, b.r * 0.025), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function easeOutBack(x) {
    const c1 = 1.35;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function drawFrame(now) {
    if (!lastFrame) lastFrame = now;
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    const t = (now - openTime) / 1000;

    ctx.clearRect(0, 0, w, h);

    // Draw all blooming flowers across the full screen
    for (const b of blooms) {
      const p = calm ? 1 : clamp((t - b.delay) / 0.72, 0, 1);
      const ease = p >= 1 ? 1 : Math.max(0, easeOutBack(p));
      drawBloom(b, t, ease);
    }

    // Soft drifting petals
    for (const pt of petals) {
      if (!calm) {
        pt.y += pt.vy * dt;
        pt.x += (pt.vx + Math.sin(t * 1.4 + pt.sway) * 14) * dt;
        pt.rot += pt.vr * dt;
        if (pt.y > h + 20) {
          pt.y = -18;
          pt.x = rand(0, w);
        }
        if (pt.x < -20) pt.x = w + 18;
        if (pt.x > w + 20) pt.x = -18;
      }
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rot);
      ctx.globalAlpha = pt.alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, pt.len * 0.5, pt.wid * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Warm floating pollen motes
    for (const m of motes) {
      if (!calm) {
        m.y += m.vy * dt;
        if (m.y < -10) {
          m.y = h + 10;
          m.x = rand(0, w);
        }
      }
      const twinkle = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 2.1 + m.phase));
      ctx.save();
      ctx.globalAlpha = twinkle * 0.68;
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (running && !calm) {
      rafId = requestAnimationFrame(drawFrame);
    } else {
      rafId = 0;
    }
  }

  return {
    start() {
      clearTimeout(fadeTimer);
      if (!blooms.length || Math.abs(w - window.innerWidth) > 2) seedLayout();
      running = true;
      openTime = performance.now();
      lastFrame = openTime;
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(drawFrame);
    },
    stop() {
      clearTimeout(fadeTimer);
      running = false;
      // Keep the flowers visible briefly while the backdrop fades out cleanly
      fadeTimer = setTimeout(() => {
        if (!running) {
          cancelAnimationFrame(rafId);
          rafId = 0;
          ctx.clearRect(0, 0, w, h);
        }
      }, 600);
    },
    resize(force = false) {
      if (!blooms.length) return;
      if (force || Math.abs(w - window.innerWidth) > 2) {
        seedLayout();
        if (running && calm) drawFrame(performance.now());
      }
    }
  };
})();

$("flowerBackdrop")?.addEventListener("click", () => {
  if (root.classList.contains("board-open")) closeShareCard();
});

$("writeWishBtn").addEventListener("click", openShareCard);
$("launchAgainBtn").addEventListener("click", resetShow);
$("shareClose").addEventListener("click", closeShareCard);
$("againBtn").addEventListener("click", resetShow);

addEventListener("keydown", (event) => {
  if (event.key === "Escape" && root.classList.contains("board-open")) {
    closeShareCard();
  }
});

/* ---------- 17. Start ---------- */

showNames();
setupWebGL();
buildCloud();
syncVisualViewport();
resize();
addEventListener("resize", resize);
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", syncVisualViewport);
  window.visualViewport.addEventListener("scroll", syncVisualViewport);
}
requestAnimationFrame(animate);

// The text is written with web fonts, so its points are found again once they are loaded
const usedLetters = `${YEAR - 1}${YEAR} Happy New Year, from ${friend}${sender}`;
if (document.fonts?.load) {
  Promise.all([
    document.fonts.load("100px Shrikhand", usedLetters),
    document.fonts.load('100px "Baloo 2"', usedLetters)
  ]).catch(() => {}).finally(prepareTexts);
} else {
  prepareTexts();
}

/* ---------- 18. 2027 Mechanical Keyboard Entry Portal ---------- */

(function initEntryGate() {
  const gate = $("entryGate");
  const deck = $("kbDeck");
  const enterKey = $("enterKey");
  const gateCanvas = $("gateFx");
  const gateCode = $("gateCode");
  const codeClear = $("codeClear");
  const gateHint = $("gateHint");
  const slots = Array.from(document.querySelectorAll(".code-slot"));
  if (!gate || !deck || !enterKey || !gateCanvas) return;

  const PASSCODE = "2027";
  let enteredCode = "";
  let errorTimer = 0;

  const gctx = gateCanvas.getContext("2d");
  let gw = 0, gh = 0, gRaf = 0, gateOpen = true, entered = false;
  let targetTiltX = 11, targetTiltY = -4, tiltX = 11, tiltY = -4;

  // Floating studio golden, cream & rose bokeh dust motes
  const motes = Array.from({ length: calm ? 10 : 34 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: rand(0.9, 2.8),
    vy: rand(-0.012, -0.004),
    vx: rand(-0.004, 0.004),
    phase: rand(0, 6.28),
    color: pick(["#fff1d2", "#f4ad1e", "#ff7a90", "#8ecae6", "#d94228"])
  }));

  let burst = [];
  let burstRings = [];

  function sizeGate() {
    gw = innerWidth;
    gh = innerHeight;
    const pr = Math.min(devicePixelRatio || 1, 2);
    gateCanvas.width = gw * pr;
    gateCanvas.height = gh * pr;
    gctx.setTransform(pr, 0, 0, pr, 0, 0);
  }

  function spawnKeyBurst(el, count = 26) {
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    for (let i = 0; i < count; i++) {
      const a = randomAngle();
      const sp = rand(90, count > 40 ? 480 : 210);
      burst.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - rand(20, 90),
        size: rand(1.6, 3.8),
        color: pick(["#fff1d2", "#f4ad1e", "#ff7a90", "#d94228", "#8ecae6"]),
        age: 0,
        life: rand(0.45, 0.95)
      });
    }
    burstRings.push({ x: cx, y: cy, size: count > 40 ? Math.max(gw, gh) * 0.55 : 95, age: 0, life: count > 40 ? 0.65 : 0.4 });
  }

  let gLast = performance.now();
  function renderGate(now) {
    if (!gateOpen) return;
    const dt = clamp((now - gLast) / 1000, 0.001, 0.05);
    gLast = now;

    // Smooth damped 3D camera tilt following cursor/finger
    tiltX = mix(tiltX, targetTiltX, 1 - Math.exp(-8 * dt));
    tiltY = mix(tiltY, targetTiltY, 1 - Math.exp(-8 * dt));
    deck.style.setProperty("--tilt-x", `${tiltX.toFixed(2)}deg`);
    deck.style.setProperty("--tilt-y", `${tiltY.toFixed(2)}deg`);

    gctx.clearRect(0, 0, gw, gh);

    // Subtle floating dust motes
    for (const m of motes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < -0.04) { m.y = 1.04; m.x = Math.random(); }
      if (m.x < -0.04) m.x = 1.04;
      if (m.x > 1.04) m.x = -0.04;
      gctx.globalAlpha = 0.22 + 0.3 * Math.abs(Math.sin(now * 0.0012 + m.phase));
      gctx.fillStyle = m.color;
      gctx.beginPath();
      gctx.arc(m.x * gw, m.y * gh, m.r, 0, Math.PI * 2);
      gctx.fill();
    }
    gctx.globalAlpha = 1;

    // Shockwave rings
    burstRings = keepAlive(burstRings, dt);
    for (const r of burstRings) {
      const left = 1 - r.age / r.life;
      gctx.strokeStyle = "#f4ad1e";
      gctx.globalAlpha = left * left * 0.72;
      gctx.lineWidth = 4 * left + 0.5;
      gctx.beginPath();
      gctx.arc(r.x, r.y, r.size * (1 - left * left * left), 0, Math.PI * 2);
      gctx.stroke();
    }

    // Sparks
    burst = keepAlive(burst, dt);
    gctx.globalCompositeOperation = "lighter";
    for (const p of burst) {
      move(p, dt, 2.2, 220);
      gctx.globalAlpha = 1 - (p.age / p.life) ** 2;
      gctx.fillStyle = p.color;
      gctx.beginPath();
      gctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      gctx.fill();
    }
    gctx.globalCompositeOperation = "source-over";
    gctx.globalAlpha = 1;

    gRaf = requestAnimationFrame(renderGate);
  }

  const pressTimers = new WeakMap();
  function pressVisual(el) {
    el.classList.add("pressed");
    clearTimeout(pressTimers.get(el));
    pressTimers.set(el, setTimeout(() => el.classList.remove("pressed"), 180));
  }

  function renderCode() {
    const isReady = enteredCode === PASSCODE;
    slots.forEach((slot, i) => {
      const ch = enteredCode[i] || "";
      slot.textContent = ch;
      slot.classList.toggle("filled", Boolean(ch));
    });
    if (codeClear) codeClear.hidden = enteredCode.length === 0;
    gateCode?.classList.toggle("ready", isReady);
    enterKey.classList.toggle("ready", isReady);
    if (gateHint && !gateCode?.classList.contains("error")) {
      gateHint.classList.toggle("ready", isReady);
      gateHint.classList.remove("error");
      gateHint.innerHTML = isReady
        ? "Code accepted — press <span>Enter ↵</span>"
        : "Enter <span>2027</span> and press <span>Enter ↵</span>";
    }
  }

  function appendDigit(digit, el) {
    if (entered) return;
    clearTimeout(errorTimer);
    gateCode?.classList.remove("error");
    deck.classList.remove("shake");
    if (gateHint) gateHint.classList.remove("error");

    if (enteredCode.length >= PASSCODE.length) {
      enteredCode = "";
    }
    enteredCode += digit;

    if (el) {
      pressVisual(el);
      spawnKeyBurst(el, 18);
    }
    sound.keyClick(false);
    renderCode();

    if (enteredCode === PASSCODE) {
      sound.codeReady();
      spawnKeyBurst(enterKey, calm ? 12 : 28);
    }
  }

  function removeLastDigit() {
    if (entered || !enteredCode.length) return;
    clearTimeout(errorTimer);
    gateCode?.classList.remove("error");
    deck.classList.remove("shake");
    if (gateHint) gateHint.classList.remove("error");
    enteredCode = enteredCode.slice(0, -1);
    sound.keyClick(false);
    renderCode();
  }

  function showCodeError() {
    pressVisual(enterKey);
    sound.keyError();
    gateCode?.classList.remove("error", "ready");
    deck.classList.remove("shake");
    void deck.offsetWidth; // restart shake animation reliably
    gateCode?.classList.add("error");
    deck.classList.add("shake");
    if (gateHint) {
      gateHint.classList.remove("ready");
      gateHint.classList.add("error");
      gateHint.innerHTML = "Enter <span>2027</span> to continue";
    }
    clearTimeout(errorTimer);
    errorTimer = setTimeout(() => {
      enteredCode = "";
      gateCode?.classList.remove("error");
      deck.classList.remove("shake");
      if (gateHint) gateHint.classList.remove("error");
      renderCode();
    }, 560);
  }

  function triggerEnter() {
    if (entered) return;
    if (enteredCode !== PASSCODE) {
      showCodeError();
      return;
    }

    entered = true;
    clearTimeout(errorTimer);
    pressVisual(enterKey);
    sound.keyClick(true);
    sound.enterChime();
    spawnKeyBurst(enterKey, calm ? 20 : 72);

    // Subtle celebration sparks behind on the main sky canvas too
    const r = enterKey.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    setTimeout(() => {
      gate.classList.add("entering");
      burstSparks(cx, cy, COLORS.marigold, calm ? 20 : 54, smallSide() * 0.72);
      burstSparks(cx, cy, COLORS.teal, calm ? 12 : 30, smallSide() * 0.55);
      Object.assign(flash, { x: cx, y: cy, color: COLORS.marigold, power: calm ? 0.12 : 0.36 });
    }, 140);

    setTimeout(() => {
      gateOpen = false;
      cancelAnimationFrame(gRaf);
      removeEventListener("resize", sizeGate);
      gate.removeEventListener("pointermove", onGatePointerMove);
      removeEventListener("keydown", onGateKeyDown);
      gate.inert = true;
      gate.classList.add("hidden");
    }, 960);
  }

  // Interactive digits (2, 0, 2, 7)
  document.querySelectorAll(".kb-digit").forEach((btn) => {
    btn.addEventListener("pointerdown", () => {
      const raw = btn.getAttribute("data-key") || "";
      const digit = raw === "2b" ? "2" : raw;
      if (digit) appendDigit(digit, btn);
    });
  });

  codeClear?.addEventListener("click", removeLastDigit);
  enterKey.addEventListener("click", triggerEnter);

  // Smooth parallax tilt on pointer move
  function onGatePointerMove(e) {
    if (!gateOpen || calm) return;
    const nx = (e.clientX / innerWidth - 0.5) * 2;
    const ny = (e.clientY / innerHeight - 0.5) * 2;
    targetTiltY = clamp(nx * 13, -14, 14);
    targetTiltX = clamp(10 - ny * 10, -2, 22);
  }

  // Physical keyboard support (must type 2027 and press Enter to continue)
  let secondTwo = false;
  function onGateKeyDown(e) {
    if (entered) return;
    if (e.key === "Enter") {
      e.preventDefault();
      triggerEnter();
    } else if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      removeLastDigit();
    } else if (/^[0-9]$/.test(e.key)) {
      let el = null;
      if (e.key === "2" || e.key === "0" || e.key === "7") {
        const key = e.key === "2" ? (secondTwo ? "2b" : "2") : e.key;
        if (e.key === "2") secondTwo = !secondTwo;
        el = document.querySelector(`.kb-digit[data-key="${key}"]`);
      }
      appendDigit(e.key, el);
    }
  }

  renderCode();
  sizeGate();
  addEventListener("resize", sizeGate);
  gate.addEventListener("pointermove", onGatePointerMove);
  addEventListener("keydown", onGateKeyDown);
  gRaf = requestAnimationFrame(renderGate);
})();
