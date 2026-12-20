'use strict';
// The relief mesh and picking code share a 10-unit grid and SW-NE diagonals.
// Simulation, minimap and saved unit positions remain in horizontal world units.
const RELIEF_STEP = 10,
  RIDGE_X = W / RELIEF_STEP + 1,
  RIDGE_Y = H / RELIEF_STEP + 1;
let landscapeGL;
function readRelief(img) {
  const n = RIDGE_X * RIDGE_Y;
  if (img.width !== RIDGE_X || img.height !== RIDGE_Y) throw Error('地形数据尺寸不匹配');
  const canvas = makeCanvas();
  canvas.width = RIDGE_X;
  canvas.height = RIDGE_Y;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, RIDGE_X, RIDGE_Y).data;
  const heights = new Float32Array(n),
    materials = new Uint8Array(n);
  let peak = 0,
    floor = 0;
  for (let i = 0; i < n; i++) {
    const h = data[i * 4] * 4 + data[i * 4 + 1] * 0.25 - 256;
    peak = Math.max(peak, h);
    floor = Math.min(floor, h);
    heights[i] = h;
    materials[i] = data[i * 4 + 2];
  }
  canvas.width = canvas.height = 1;
  return { heights, materials, peak, floor };
}
function groundHeight(x, y) {
  const h = terrain?.relief?.heights;
  if (!h) return 0;
  const u = clamp(x / RELIEF_STEP, 0, RIDGE_X - 1.00001),
    v = clamp(y / RELIEF_STEP, 0, RIDGE_Y - 1.00001),
    col = Math.floor(u),
    row = Math.floor(v),
    a = row * RIDGE_X + col,
    b = a + RIDGE_X,
    s = u - col,
    t = v - row;
  return s + t < 1
    ? h[a] * (1 - s - t) + h[a + 1] * s + h[b] * t
    : h[b + 1] * (s + t - 1) + h[a + 1] * (1 - t) + h[b] * (1 - s);
}
// A shallower camera angle on close inspection exposes the front faces.
// Canvas-only clients keep the same fixed pitch as their software rasterizer.
function riseFactor() {
  return terrain?.relief?.software ? 0.84 : 0.68 + 0.32 * clamp((cam.z - 0.45) / 1.9, 0, 1);
}
function terrainY(x, y) {
  return y * 0.5 - (terrain?.relief ? groundHeight(x, y) * riseFactor() : 0);
}
// A plane starts to climb before a ridge. Propagate a clearance envelope
// across cells once, and interpolate it instead of following individual rocks.
function clearanceGrid(heights) {
  const envelope = new Float32Array(N);
  for (let row = 0; row < NY; row++)
    for (let col = 0; col < NX; col++) {
      let high = 0;
      for (let dy = 0; dy <= 4; dy++)
        for (let dx = 0; dx <= 4; dx++) high = Math.max(high, heights[(row * 4 + dy) * RIDGE_X + col * 4 + dx]);
      envelope[row * NX + col] = high;
    }
  for (let i = 0; i < N; i++) if (i % NX) envelope[i] = Math.max(envelope[i], envelope[i - 1] - 13);
  for (let i = N - 1; i >= 0; i--)
    if (i % NX < NX - 1) envelope[i] = Math.max(envelope[i], envelope[i + 1] - 13);
  for (let i = NX; i < N; i++) envelope[i] = Math.max(envelope[i], envelope[i - NX] - 13);
  for (let i = N - NX - 1; i >= 0; i--) envelope[i] = Math.max(envelope[i], envelope[i + NX] - 13);
  return envelope;
}
function flightLevel(x, y) {
  const m = terrain.relief;
  const surface = (m.ceiling ??= clearanceGrid(m.heights));
  const u = clamp(x / CELL - 0.5, 0, NX - 1.00001),
    v = clamp(y / CELL - 0.5, 0, NY - 1.00001);
  const i = Math.floor(u) + Math.floor(v) * NX,
    s = u % 1,
    t = v % 1;
  return (
    ((1 - s) * surface[i] + s * surface[i + 1]) * (1 - t) +
    ((1 - s) * surface[i + NX] + s * surface[i + NX + 1]) * t
  );
}
function shotY(x, y, air) {
  return air && terrain.relief ? y / 2 - flightLevel(x, y) * riseFactor() : terrainY(x, y);
}
function groundY(a) {
  // All parking spots share the field's level apron, including the pads
  // at its downhill edge. Retain this anchor for the last repair pulse.
  if (terrain?.relief && (a.apron || (a.pad && isParked(a)))) {
    const field = run.alive(a.apron || a.homeId);
    if (field) return a.y * 0.5 - groundHeight(field.x, field.y) * riseFactor();
  }
  if (terrain?.relief && D[a.k]?.air && a.hp != null) {
    const phase = flightPhase(a),
      origin = phase < 1 && run.alive(a.homeId);
    const z = flightLevel(a.x, a.y) * phase + (origin ? groundHeight(origin.x, origin.y) * (1 - phase) : 0);
    return a.y * 0.5 - z * riseFactor();
  }
  return terrainY(a.x, a.y);
}
// Follow the camera ray from south to north. At a fold pick the nearest
// triangle, not an arbitrary intersection on the hidden slope.
function unprojectY(x, y) {
  const m = terrain?.relief;
  if (!m || y < 0 || y > H * 0.5) return 2 * y;
  const mult = riseFactor(),
    u = clamp(x / RELIEF_STEP, 0, RIDGE_X - 1.00001),
    s = u - Math.floor(u),
    dx = RELIEF_STEP * (1 - s);
  const lo = Math.max(0, Math.floor(((y + m.floor * mult) * 2) / RELIEF_STEP));
  let row = Math.min(RIDGE_Y - 1, Math.ceil(((y + m.peak * mult) * 2) / RELIEF_STEP)),
    end = row * RELIEF_STEP,
    r = terrainY(x, end);
  for (row--; row >= lo; row--) {
    const a = row * RELIEF_STEP,
      mid = a + dx,
      c = terrainY(x, mid);
    if (c <= y && y <= r) return r === c ? end : mid + ((end - mid) * (y - c)) / (r - c);
    const l = terrainY(x, a);
    if (l <= y && y <= c) return l === c ? mid : a + (dx * (y - l)) / (c - l);
    end = a;
    r = l;
  }
  return y * 2;
}
function releaseRelief() {
  if (landscapeGL) landscapeGL.clear();
  if (terrain?.relief) delete terrain.relief.software;
}
function sheetInfo(img) {
  const tile = Array.isArray(img),
    images = tile ? img : [img],
    w = images[0].width,
    h = images[0].height;
  return { images, w, h, width: w * (tile ? 2 : 1), height: h * (tile ? 2 : 1) };
}
// On devices without a usable WebGL context, project the very same coloured
// height field once into a smaller 2D canvas. Each column is scan converted
// north to south so nearer cliff faces cover the back slope.
function softwareTerrain(img, field) {
  const { images, w, h, width, height } = sheetInfo(img);
  const c = makeCanvas();
  c.width = width;
  c.height = height / 2;
  const out = c.getContext('2d'),
    raster = out.createImageData(width, c.height),
    dst = new Uint32Array(raster.data.buffer);
  const tile = makeCanvas();
  tile.width = w;
  tile.height = h;
  const g = tile.getContext('2d', { willReadFrequently: true });
  const prev = new Float32Array(width).fill(-1),
    last = new Uint32Array(width);
  for (let k = 0; k < images.length; k++) {
    g.drawImage(images[k], 0, 0);
    const src = new Uint32Array(g.getImageData(0, 0, w, h).data.buffer),
      left = (k % 2) * w,
      top = (k >> 1) * h;
    for (let y = 0; y < h; y++) {
      const row = top + y,
        y0 = row >> 2,
        t = (row & 3) * 0.25;
      for (let x = 0; x < w; x++) {
        const col = x + left,
          s = (col & 3) * 0.25,
          a = (col >> 2) + y0 * RIDGE_X,
          b = a + RIDGE_X,
          F = field.heights;
        const z =
          s + t < 1
            ? F[a] * (1 - s - t) + F[a + 1] * s + F[b] * t
            : F[b + 1] * (s + t - 1) + F[a + 1] * (1 - t) + F[b] * (1 - s);
        const py = row * 0.5 - (z * 0.84 * width) / W,
          color = src[y * w + x];
        for (let v = Math.max(0, Math.floor(prev[col]) + 1); v <= py && v < height / 2; v++)
          dst[v * width + col] = v * 2 < prev[col] + py && last[col] ? last[col] : color;
        prev[col] = py;
        last[col] = color;
      }
    }
  }
  out.putImageData(raster, 0, 0);
  tile.width = tile.height = 1;
  return c;
}
// Periodic microrelief. RGB packs soil grain, chipped rock, and fractured
// crust. A few independent scales keep the highest zoom level detailed.
function microRelief() {
  const size = 512,
    tex = new Uint8Array(size * size * 4),
    rng = roll(553106);
  const random = Float32Array.from({ length: size * size }, () => rng() - 0.5);
  function n(x, y, step) {
    const a = Math.floor(x / step),
      b = Math.floor(y / step),
      u = x / step - a,
      v = y / step - b,
      w = size / step - 1,
      L = a & w,
      R = (a + 1) & w,
      T = (b & w) * size,
      B = ((b + 1) & w) * size;
    return (
      ((1 - u) * random[L + T] + u * random[R + T]) * (1 - v) +
      ((1 - u) * random[L + B] + u * random[R + B]) * v
    );
  }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x,
        j = i * 4;
      const a = n(x, y, 16),
        b = n(y, x, 8),
        d = n(x, y, 4),
        e = n(y, x, 2);
      const u = x + a * 7 + 3 * d + e,
        v = y + b * 5 + 3 * e + random[i];
      let r1 = 1e6,
        r2 = 1e6;
      for (let p = Math.floor(v / 32) - 1; p <= Math.floor(v / 32) + 1; p++)
        for (let q = Math.floor(u / 32) - 1; q <= Math.floor(u / 32) + 1; q++) {
          const k = (p & 15) * 16 + (q & 15);
          const dx = u - 32 * q - 16 - 24 * random[k],
            dy = v - 32 * p - 16 - 24 * random[k + 352];
          const r = dx * dx + dy * dy;
          if (r < r1) {
            r2 = r1;
            r1 = r;
          } else if (r < r2) r2 = r;
        }
      const edge = Math.sqrt(r2) - Math.sqrt(r1);
      const grit = random[i] * 105 + e * 85 + d * 89 + b * 54 + a * 64;
      const fissure = clamp(1 - edge * 0.43, 0, 1);
      const lip = clamp(1 - Math.abs(edge - 3.1) * 0.62, 0, 1);
      tex[j] = clamp(127 + grit, 0, 255);
      tex[j + 1] = clamp(
        148 + grit * 0.52 + 54 * a - 128 * fissure + 45 * lip - 77 * Math.abs(2 * d + 0.46 * b),
        0,
        255
      );
      tex[j + 2] = clamp(128 + grit * 0.3 + lip * 44 - fissure * 126, 0, 255);
      tex[j + 3] = 255;
    }
  return tex;
}

// A single offscreen WebGL context is reused for all battles. It only
// redraws when the camera moves. Sprites and the HUD stay on their 2D canvas.
function makeLandscapeGL() {
  const canvas = makeCanvas();
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: true,
    stencil: false,
    preserveDrawingBuffer: true,
  });
  if (!gl?.createShader || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 3456) return null;
  const program = gl.createProgram();
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  compile(
    gl.VERTEX_SHADER,
    `
 attribute vec4 topo;
 uniform vec4 view;
 uniform float tilt;
 varying highp vec4 p;
 void main(){
  p=topo;
  vec2 plane=vec2(p.x,.5*p.y-tilt*p.z);
  gl_Position=vec4((plane-view.xy)*view.zw*vec2(2.,-2.)+vec2(-1.,1.),.95-p.y/4600.,1.);
 }`
  );
  compile(
    gl.FRAGMENT_SHADER,
    `
 precision highp float;
 varying vec4 p;
 uniform sampler2D tint,grit;
 uniform vec2 invExtent;
 uniform float biome;
 void main(){
  vec3 albedo=texture2D(tint,p.xy*invExtent).rgb;
  float stone=clamp(p.w,0.,1.);
  // Detail material wraps the steep faces in height space. Sampling only
  // horizontal UVs would stretch a cliff's top edge across its whole face.
  vec2 uv=vec2(p.x,p.y-p.z*1.38);
  vec3 fine=texture2D(grit,uv*vec2(.0053,.0039)).rgb-vec3(.5);
  vec3 med=texture2D(grit,vec2(uv.x*.8-uv.y*.6,uv.x*.6+uv.y*.8)*.00208).rgb-vec3(.5);
  vec3 broad=texture2D(grit,uv*vec2(.00087,.00128)).rgb-vec3(.5);
  float dirt=fine.r*.44+med.r*.32+broad.r*.21;
  vec2 wallUV=vec2(p.x+.18*p.y,p.z-.39*p.y);
  vec3 fracture=texture2D(grit,vec2(wallUV.x*.00137,wallUV.y*.0018)+.012*med.rb).rgb-.5;
  float rock=fine.g*.62+med.g*.54+broad.b*.17+med.r*.27+fracture.b*.47+fracture.g*.28;
  rock+=.125*smoothstep(.19,.31,med.g)-.15*smoothstep(.22,.33,-fracture.g);
  if(biome>1.5){
    dirt*=.52;
    rock*=1.-.47*smoothstep(.46,.91,albedo.b);
  }else if(biome>.5){
    float bed=p.z+med.r*3.+broad.r*7.;
    rock+=.10*sin(bed*1.34)+.083*sin(bed*.55)-.12*smoothstep(.78,1.,sin(bed*.86));
    dirt+=med.b*.13+broad.b*.26;
  }else{
    dirt+=.16*med.g;
    albedo.g+=.021*(med.r-fine.g)*(1.-stone);
  }
  float detail=mix(dirt,rock,stone);
  if(p.w<-.4){
    float water=texture2D(grit,p.xy*vec2(.0011,.0084)).r-.5;
    detail=.29*water+.17*broad.r+.16*fine.r;
  }
  gl_FragColor=vec4(albedo*(1.+detail),1.);
 }`
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  const attr = gl.getAttribLocation(program, 'topo'),
    uniform = (k) => gl.getUniformLocation(program, k);
  const view = uniform('view'),
    tilt = uniform('tilt');
  gl.uniform2f(uniform('invExtent'), 1 / W, 1 / H);
  gl.uniform1i(uniform('tint'), 0);
  gl.uniform1i(uniform('grit'), 1);
  const texture = (unit, repeat) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, axis, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, repeat ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  };
  texture(1, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, microRelief());
  gl.generateMipmap(gl.TEXTURE_2D);
  // 48 x 48 blocks share their triangle strip. Rebase attribute 0 per draw
  // call, keeping indices 16-bit even on WebGL 1 mobile devices.
  const chunk = 48,
    span = chunk * RELIEF_STEP,
    indices = [];
  for (let y = 0; y < chunk; y++) {
    const row = y * RIDGE_X;
    if (y) indices.push(row);
    for (let x = 0; x <= chunk; x++) indices.push(row + x, row + x + RIDGE_X);
    if (y + 1 < chunk) indices.push(row + chunk + RIDGE_X);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(attr);
  let textureMap,
    mesh,
    loaded,
    camera = '',
    patches = [];
  function clear() {
    if (textureMap) gl.deleteTexture(textureMap);
    if (mesh) gl.deleteBuffer(mesh);
    textureMap = mesh = loaded = null;
    camera = '';
    patches = [];
  }
  function load(map) {
    clear();
    const { images, w, h, width, height } = sheetInfo(map.img);
    textureMap = texture(0, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    images.forEach((img, k) =>
      gl.texSubImage2D(gl.TEXTURE_2D, 0, (k % 2) * w, (k >> 1) * h, gl.RGBA, gl.UNSIGNED_BYTE, img)
    );
    const { heights, materials } = map.relief,
      vertices = new Float32Array(heights.length * 4);
    for (let i = 0; i < heights.length; i++) {
      vertices[4 * i] = (i % RIDGE_X) * RELIEF_STEP;
      vertices[4 * i + 1] = Math.floor(i / RIDGE_X) * RELIEF_STEP;
      vertices[4 * i + 2] = heights[i];
      vertices[4 * i + 3] = materials[i] ? (materials[i] - 1) / 254 : -1;
    }
    for (let y = 0; y < RIDGE_Y - 1; y += chunk)
      for (let x = 0; x < RIDGE_X - 1; x += chunk) {
        const first = y * RIDGE_X + x;
        let top = Infinity,
          bottom = -Infinity;
        for (let j = 0; j <= chunk; j++)
          for (let i = 0; i <= chunk; i++) {
            const z = heights[first + j * RIDGE_X + i],
              v = (y + j) * RELIEF_STEP * 0.5;
            top = Math.min(top, v - Math.max(0, z));
            bottom = Math.max(bottom, v - Math.min(0, z));
          }
        patches.push({ left: x * RELIEF_STEP, top, bottom, offset: first * 16 });
      }
    gl.uniform1f(uniform('biome'), map.id - 3);
    mesh = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    if (gl.getError() !== gl.NO_ERROR) throw Error('地形纹理上传失败');
    loaded = map;
  }
  function draw(map, x, y, w, h) {
    if (gl.isContextLost?.()) throw Error('地形绘图上下文已失效');
    if (loaded !== map) load(map);
    const width = stage.width + Math.ceil(6 * ratio),
      height = stage.height + Math.ceil(6 * ratio);
    const key = [x, y, w, h, width, height].join(',');
    if (camera !== key) {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      gl.clearColor(0.14, 0.18, 0.21, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform4f(view, x, y, 1 / w, 1 / h);
      gl.uniform1f(tilt, riseFactor());
      for (const b of patches) {
        if (b.left > x + w || b.left + span < x || b.top > y + h || b.bottom < y) continue;
        gl.vertexAttribPointer(attr, 4, gl.FLOAT, false, 16, b.offset);
        gl.drawElements(gl.TRIANGLE_STRIP, indices.length, gl.UNSIGNED_SHORT, 0);
      }
      camera = key;
    }
    ctx.drawImage(canvas, x, y, w, h);
  }
  return { draw, clear };
}
function drawRelief(x, y, w, h) {
  const m = terrain.relief;
  if (!m.software && landscapeGL !== null) {
    try {
      if (landscapeGL === undefined) landscapeGL = makeLandscapeGL();
      if (landscapeGL) {
        landscapeGL.draw(terrain, x, y, w, h);
        return;
      }
    } catch (error) {
      console.warn('改用离屏地形绘制', error.message);
      releaseRelief();
      landscapeGL = null;
    }
  }
  const plate = (m.software ??= softwareTerrain(terrain.img, m));
  const sx = plate.width / W,
    sy = (plate.height * 2) / H;
  ctx.drawImage(plate, x * sx, y * sy, w * sx, h * sy, x, y, w, h);
}
