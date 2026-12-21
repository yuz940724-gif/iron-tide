'use strict';
// Orthographic close-up renderer. All factions share each mesh. Dynamic parts
// are rigid transforms in model space, never extra fields on saved actors.
let modelGPU,
  modelPack,
  modelLoading,
  modelSleep = false;
const modelTiles = new Map();
let modelPressure = 0,
  modelEconomy = false;
// The mini game requests 40 Hz. Ignore one-off hitches during startup, but
// reduce work if frames consistently miss even 30 Hz. Recover gradually.
function modelFrame(dt) {
  if (!modelGPU || !modelStats.meshes || dt <= 0 || dt >= 0.125) return;
  modelPressure = clamp(modelPressure + (dt > 0.036 ? 3 : dt < 0.03 ? -1 : 0), 0, 80);
  if (modelPressure >= 48) modelEconomy = true;
  if (!modelPressure) modelEconomy = false;
}
let modelMotion = new WeakMap();
const modelStats = { visible: 0, meshes: 0, poses: 0, draws: 0, triangles: 0, buffers: 0, density: 0 };

function readModels(buffer) {
  const view = new DataView(buffer),
    library = new Map();
  if (view.getUint32(0) !== 0x49544d01) throw Error('模型版本不匹配');
  let i = 4;
  while (i < view.byteLength) {
    const len = view.getUint8(i++);
    let name = '';
    for (let k = 0; k < len; k++) name += String.fromCharCode(view.getUint8(i++));
    const count = view.getUint8(i++),
      parts = [];
    let total = 0;
    for (let p = 0; p < count; p++) {
      const type = view.getUint8(i++),
        x = view.getInt16(i, true) / 128,
        y = view.getInt16(i + 2, true) / 128,
        vertices = view.getUint16(i + 4, true),
        faces = view.getUint16(i + 6, true),
        colors = view.getUint8(i + 8);
      const palette = i + 9,
        points = palette + 7 * colors,
        indices = points + vertices * 7;
      i = indices + faces * 7;
      if (!faces || !vertices || !colors || i > view.byteLength) throw Error(name);
      parts.push({ type, x, y, vertices, faces, points, indices, palette, colors, offset: total * 3 });
      total += faces;
    }
    library.set(name, { name, parts, total, view });
  }
  return library;
}
// Convert the visible type only, once, to a GPU-native 16-byte vertex.
// Position (short x3), two paint swatches (u8 x6), normal + sky exposure (i8 x4).
function modelVertices(mesh) {
  const data = new ArrayBuffer(mesh.total * 3 * 16),
    bytes = new Uint8Array(data),
    shorts = new Int16Array(data);
  const src = mesh.view;
  let dest = 0;
  for (const part of mesh.parts) {
    const { points, indices, faces, vertices, palette, colors } = part;
    for (let i = indices; i < indices + faces * 7; i += 7) {
      const paint = src.getUint8(i + 6),
        color = palette + 7 * paint,
        lit = src.getUint8(color + 6);
      if (paint >= colors) throw Error(mesh.name);
      for (let j = 0; j < 3; j++) {
        const idx = src.getUint16(i + j * 2, true),
          at = points + idx * 7,
          o = dest + 16 * j;
        if (idx >= vertices) throw Error(mesh.name);
        for (let k = 0; k < 3; k++) shorts[(o >> 1) + k] = src.getInt16(at + k * 2, true);
        for (let k = 0; k < 6; k++) bytes[o + 6 + k] = src.getUint8(color + k);
        bytes[o + 15] = lit ? 255 : src.getUint8(at + 6) >> 1;
      }
      const t = dest >> 1;
      const ux = shorts[t + 8] - shorts[t],
        uy = shorts[t + 9] - shorts[t + 1],
        uz = shorts[t + 10] - shorts[t + 2],
        vx = shorts[t + 16] - shorts[t],
        vy = shorts[t + 17] - shorts[t + 1],
        vz = shorts[t + 18] - shorts[t + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx,
        r = 127 / Math.max(1, Math.sqrt(x * x + y * y + z * z));
      for (let o = dest; o < dest + 48; o += 16) {
        bytes[o + 12] = Math.round(x * r);
        bytes[o + 13] = Math.round(y * r);
        bytes[o + 14] = Math.round(z * r);
      }
      dest += 48;
    }
  }
  return bytes;
}
const modelVertexSource = `
 attribute vec3 pos, blue, red;
 attribute vec4 normalSky;
 uniform vec4 rowX,rowY,rowZ,projection,paint;
 uniform float shadow;
 uniform vec2 clipScale;
 varying lowp vec4 shade;
 varying highp vec3 point;
 void main(){
   vec4 q=vec4(pos/128.,1.);
   vec3 p=vec3(dot(q,rowX),dot(q,rowY),dot(q,rowZ));
   point=p;
   float height=projection.w;
   vec2 pixel=vec2(p.x,.5*p.y-p.z*height);
   float depth=-.004*(p.y*height+p.z*.5);
   if(shadow>0.){
     pixel=shadow>1.?vec2(p.x,.5*p.y):vec2(p.x+.62*p.z,.5*p.y+.165*p.z);
     depth=.92;
     shade=vec4(.018,.026,.042,shadow>1.?.32:.4);
   }else{
     vec3 n=vec3(dot(rowX.xyz,normalSky.xyz),dot(rowY.xyz,normalSky.xyz),dot(rowZ.xyz,normalSky.xyz));
     vec3 eye=normalize(vec3(0.,height,.5));
     if(dot(n,eye)<0.)n=-n;
     vec3 key=normalize(vec3(-.68,-.33,1.));
     float sky=clamp(normalSky.w*1.92,0.,1.);
     float direct=max(dot(n,key),0.);
     float spec=pow(max(0.,dot(n,normalize(eye+key))),22.);
     float edge=pow(clamp(1.-dot(n,eye),0.,1.),4.);
     vec3 c=mix(blue,red,paint.a);
     float team=max(0.,(red.r-blue.r+blue.b-red.b)*.5);
     c=clamp(c+paint.rgb*team,0.,1.);
     float light=.52+.14*n.z+.61*direct+.11*max(0.,n.x);
     vec3 rgb=c*light*vec3(1.02,1.,.98)+vec3(.007,.016,.034);
     rgb+=vec3(.95,.98,1.)*(spec*(.12+.34*c.b)+edge*.075);
     rgb*=.61+.43*sky;
     if(normalSky.a<0.)rgb=c*1.12;
     shade=vec4(rgb,1.);
   }
   gl_Position=vec4(projection.xy+pixel*projection.z*clipScale,depth,1.);
 }`;
const modelFragmentSource = `
 precision mediump float;
 varying lowp vec4 shade;
 varying highp vec3 point;
 void main(){
   // Object-space finish, stable while panning. Shadows are premultiplied.
   highp vec3 v=fract(floor(point*2.3)*.1031);
   v+=dot(v,v.yzx+33.33);
   float grain=fract((v.x+v.y)*v.z);
   gl_FragColor=vec4(shade.rgb*(.962+.076*grain),shade.a);
 }`;
const modelPaint = [
  [0, 0, 0, 0],
  [0, 0, 0, 1],
  [0.14, 0.6, -0.04, 1],
  [-0.22, 0.12, 1.07, 1],
  [-0.3, 0.6, 0.75, 1],
];
const modelWidth = 1024,
  modelHeight = 896;
function createModelRenderer() {
  const canvas = makeCanvas();
  canvas.width = canvas.height = 1;
  const gl = canvas.getContext('webgl', {
    alpha: true,
    depth: true,
    stencil: false,
    premultipliedAlpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  if (!gl?.createShader || gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) < modelWidth) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, modelVertexSource],
    [gl.FRAGMENT_SHADER, modelFragmentSource],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const clipScale = gl.getUniformLocation(program, 'clipScale');
  const attrs = ['pos', 'blue', 'red', 'normalSky'].map((n) => gl.getAttribLocation(program, n));
  const [rx, ry, rz, projection, paint, shadow] = ['rowX', 'rowY', 'rowZ', 'projection', 'paint', 'shadow'].map(
    (n) => gl.getUniformLocation(program, n)
  );
  for (const attr of attrs) gl.enableVertexAttribArray(attr);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.SCISSOR_TEST);
  const buffers = new Map();
  let cached = new Map(),
    used = 0;
  function clear() {
    for (const buf of buffers.values()) gl.deleteBuffer(buf);
    buffers.clear();
    cached.clear();
    used = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    canvas.width = canvas.height = 1;
    modelStats.buffers = 0;
  }
  function bind(mesh) {
    let buffer = buffers.get(mesh);
    if (!buffer) {
      const data = modelVertices(mesh);
      while (used + data.length > 4200000 && buffers.size) {
        const oldest = buffers.keys().next().value;
        used -= oldest.total * 48;
        gl.deleteBuffer(buffers.get(oldest));
        buffers.delete(oldest);
      }
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      if (gl.getError() !== gl.NO_ERROR) {
        gl.deleteBuffer(buffer);
        throw Error('模型缓冲区不可用');
      }
      used += data.length;
      modelStats.buffers = used;
    } else {
      buffers.delete(mesh);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    }
    buffers.set(mesh, buffer);
    gl.vertexAttribPointer(attrs[0], 3, gl.SHORT, false, 16, 0);
    gl.vertexAttribPointer(attrs[1], 3, gl.UNSIGNED_BYTE, true, 16, 6);
    gl.vertexAttribPointer(attrs[2], 3, gl.UNSIGNED_BYTE, true, 16, 9);
    gl.vertexAttribPointer(attrs[3], 4, gl.BYTE, true, 16, 12);
  }
  function render(tiles) {
    if (gl.isContextLost?.()) throw Error('模型绘图上下文已失效');
    let width = 256,
      height = 256;
    for (const t of tiles) {
      width = Math.max(width, Math.ceil((t.x + t.w) / 128) * 128);
      height = Math.max(height, Math.ceil((t.y + t.h) / 128) * 128);
    }
    // Grow in buckets. Keep the backing store stable during pinch and
    // tracking. Drop back to a single pixel on exit or memory pressure.
    if (canvas.width < width || canvas.height < height) {
      if (canvas.width < width) canvas.width = width;
      if (canvas.height < height) canvas.height = height;
      if (gl.drawingBufferWidth !== canvas.width || gl.drawingBufferHeight !== canvas.height)
        throw Error('近景显存不足');
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(clipScale, 2 / canvas.width, -2 / canvas.height);
      cached.clear();
    }
    const next = new Map();
    let bound = null;
    for (const tile of tiles) {
      const { x, y, w, h, px, mesh, team, lift, parts, casts } = tile;
      const slot = [x, y, w, h, px].join(',');
      next.set(slot, tile.key);
      if (cached.get(slot) === tile.key) continue;
      gl.scissor(x, canvas.height - y - h, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (mesh !== bound) {
        bind(mesh);
        bound = mesh;
      }
      gl.uniform4fv(paint, modelPaint[team]);
      gl.uniform4f(
        projection,
        (2 * (x + tile.ax * px + 2)) / canvas.width - 1,
        1 - (2 * (y + tile.ay * px + 2)) / canvas.height,
        px,
        lift
      );
      for (let i = 0; i < parts.length; i++) {
        const t = parts[i],
          part = mesh.parts[i];
        gl.uniform4fv(rx, t.x);
        gl.uniform4fv(ry, t.y);
        gl.uniform4fv(rz, t.z);
        if (casts) {
          gl.uniform1f(shadow, 1);
          gl.drawArrays(gl.TRIANGLES, part.offset, part.faces * 3);
        }
        gl.uniform1f(shadow, tile.silhouette ? 2 : 0);
        gl.drawArrays(gl.TRIANGLES, part.offset, part.faces * 3);
        modelStats.draws += casts ? 2 : 1;
        modelStats.triangles += part.faces * (casts ? 2 : 1);
      }
    }
    cached = next;
  }
  return { canvas, render, clear };
}
function warmModels() {
  if (modelSleep || modelPack || modelLoading || modelGPU === null) return;
  try {
    if (!modelGPU) modelGPU = createModelRenderer();
    if (!modelGPU) return;
    const pending = modelBytes();
    modelLoading = pending;
    pending
      .then((data) => {
        if (modelLoading === pending) modelPack = readModels(data);
      })
      .catch((e) => {
        console.warn('近景模型暂不可用', e.message);
      })
      .finally(() => {
        if (modelLoading === pending) modelLoading = null;
      });
  } catch (e) {
    console.warn('使用预渲染单位', e.message);
    modelGPU = null;
  }
}
function releaseModels(memoryPressure = false) {
  modelTiles.clear();
  modelMotion = new WeakMap();
  modelLoading = modelPack = null;
  modelGPU?.clear();
  modelSleep = memoryPressure;
  modelPressure = 0;
  modelEconomy = false;
}

// Retain the vehicle's course when combat redirects a.dir to aim. This is
// display-only history, so turning a turret cannot change range or pathfinding.
const angularDelta = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function modelPose(a, mesh) {
  const d = D[a.k],
    time = run.time,
    dir = a.dir || 0;
  const jointed = mesh.parts.some((p) => p.type === 1);
  let state = modelMotion.get(a);
  if (!state) {
    state = { x: a.x, y: a.y, dir, time, course: dir, bank: 0 };
    modelMotion.set(a, state);
  }
  const dt = time - state.time;
  if (dt > 0) {
    const dx = a.x - state.x,
      dy = a.y - state.y;
    if (dx * dx + dy * dy > 0.0001) state.course = dt > 0.5 ? dir : Math.atan2(dy, dx);
    else if (!a.victim && time - a.fire > 1.5 && a.moving) state.course = dir;
    if (d.air) {
      const roll = clamp((angularDelta(dir - state.dir) / dt) * 0.27, -0.46, 0.46);
      state.bank += (roll - state.bank) * (1 - Math.exp(-dt * 8));
    }
    state.x = a.x;
    state.y = a.y;
    state.time = time;
    state.dir = dir;
  }
  const parked = isParked(a),
    animate = !reducedMotion.matches;
  const snap = (v, n) => Math.round(v * n) / n;
  const yaw = d.b ? (a.turned ? Math.PI / 2 : 0) : snap(jointed ? state.course : dir, cam.z >= 2 ? 128 : 40);
  const aim = jointed ? snap(angularDelta(dir - yaw), 96) : 0;
  let roll = 0,
    pitch = 0,
    phase = 0;
  if (animate && !parked && d.air) {
    roll = snap(state.bank, 40);
    pitch = snap(Math.sin(flightPhase(a) * Math.PI) * (a.flight === 'return' ? -0.14 : 0.18), 48);
  } else if (animate && d.water && !d.b) {
    roll = snap(Math.sin(time * 1.9 + a.id) * 0.035, 80);
    pitch = snap(Math.sin(time * 1.45 + a.id) * 0.014, 110);
  } else if (cam.z >= 1.6 && !d.b && !d.water && !d.air && !d.inf && terrain?.relief) {
    // Sample the wheelbase rather than individual ground triangles. A
    // capped gradient keeps the hull planted beside cliffs and bridge lips.
    const u = Math.cos(yaw),
      v = Math.sin(yaw);
    function grade(dx, dy) {
      const h = groundHeight(a.x + dx, a.y + dy) - groundHeight(a.x - dx, a.y - dy);
      const slope = h / (2 * Math.hypot(dx, dy));
      return Math.abs(slope) < 0.035 ? 0 : snap(clamp(slope, -0.12, 0.12), 48);
    }
    pitch = grade(u * 20, v * 20);
    roll = grade(-v * 14, u * 14);
  }
  if (d.inf && a.moving && animate) phase = snap(Math.sin(time * 12 + a.id), 6);
  if (a.k === 'radar' && animate && run.p[a.s].out >= run.p[a.s].use) phase = snap(time * 0.81, 24);
  if (a.k === 'heli') phase = parked || !animate ? Math.PI / 4 : time * 39;
  const recoil = jointed && animate ? snap(1 - clamp((time - a.fire) / 0.19, 0, 1), 5) : 0;
  return { yaw, aim, roll, pitch, phase, recoil };
}
// World transforms also project the pointer on the CPU. Use three affine
// rows so an exact tap does not require a synchronous GPU readback.
function modelTransform(pose, part) {
  const { yaw, aim, roll, pitch, phase, recoil } = pose;
  const { type, x, y } = part;
  const aft = type === 2,
    gun = type === 1 || aft,
    leg = type === 5 || type === 6;
  let spin = gun ? aim : 0;
  // Keep stern guns trained aft when the target is inside the blind
  // arc of the superstructure. Avoid swinging across the bow on idle.
  if (aft) spin = Math.abs(aim) < 0.94 ? 0 : clamp(angularDelta(aim - Math.PI), -2.18, 2.18);
  if (type === 1 && x > 18) spin = clamp(aim, -2.18, 2.18);
  if (type === 3 || type === 4) spin = phase;
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch),
    cr = Math.cos(roll),
    sr = Math.sin(roll);
  const cs = Math.cos(spin),
    sn = Math.sin(spin),
    slide = gun ? (aft ? 1 : -1) * recoil * 1.55 : 0;
  const step = leg ? (type === 5 ? 1 : -1) * phase * 0.42 : 0;
  const csLeg = Math.cos(step),
    snLeg = Math.sin(step);
  function row(a, b, d) {
    const u = a * cs + b * sn,
      v = b * cs - a * sn;
    const dx = u * csLeg + d * snLeg,
      dz = d * csLeg - u * snLeg;
    return [
      dx,
      v,
      dz,
      (a - u) * x + (b - v) * y + u * slide + (d - dz) * 11.38 + (leg ? Math.max(0, step * 3) * d : 0),
    ];
  }
  return {
    x: row(c * cp, -s * cr - c * sp * sr, s * sr - c * sp * cr),
    y: row(s * cp, c * cr - s * sp * sr, -c * sr - s * sp * cr),
    z: row(sp, sr * cp, cp * cr),
  };
}
function modelSlot(a) {
  const mesh = modelPack.get(a.k === 'miner' && a.cargo >= 120 ? 'minerfull' : a.k);
  if (!mesh) return;
  const d = D[a.k],
    team = a.s,
    pose = modelPose(a, mesh);
  const { yaw, aim, roll, pitch, phase, recoil } = pose;
  const lift = Math.round(100 * (0.84 + 0.1 * clamp((cam.z - 1) / 2, 0, 1))) / 100;
  const key = [mesh.name, team, yaw, aim, roll, pitch, phase, recoil, lift].join('/');
  const m = art[mesh.name + '0'],
    r = m.scale;
  const ax = m.ax / r + (a.k === 'siege' ? 16 : 5),
    ay = m.ay / r + Math.ceil((0.1 * m.ay) / r) + (d.air ? 14 : a.k === 'volley' ? 13 : 6);
  const w0 = ax + (m.w - m.ax) / r + 6,
    h0 = ay + (m.h - m.ay) / r + (d.air ? 20 : 7);
  return { mesh, key, team, lift, pose, ax, ay, w0, h0, casts: !d.air && (!d.water || d.b) };
}
// Fit the visible poses, not the entire army, into one bounded depth atlas.
// Use the same slot across frames even when a turret, radar or rotor turns.
function layoutModels(tiles, px) {
  let x = 0,
    y = 0,
    rowH = 0;
  for (const t of tiles) {
    t.px = t.silhouette ? px * 0.45 : px;
    t.w = Math.ceil(t.w0 * t.px) + 4;
    t.h = Math.ceil(t.h0 * t.px) + 4;
    if (x + t.w > modelWidth) {
      y += rowH;
      x = rowH = 0;
    }
    if (t.w > modelWidth || y + t.h > (modelEconomy ? 512 : modelHeight)) return false;
    t.x = x;
    t.y = y;
    rowH = Math.max(rowH, t.h);
    x += t.w;
  }
  return true;
}
function prepareModels(nearby) {
  modelTiles.clear();
  Object.assign(modelStats, { visible: 0, meshes: 0, poses: 0, draws: 0, triangles: 0, density: 0 });
  if (!modelGPU || !modelPack || modelSleep) return;
  const actors = [],
    z = cam.z;
  for (const a of nearby) {
    const d = D[a.k],
      p = project(a),
      y = p.y - flightHeight(a) * z;
    const m = art[a.k + a.s],
      r = (z * actorScale(a)) / m.scale,
      slack = z * (d.air ? 19 : 9);
    if (
      p.x + (m.w - m.ax) * r < -slack ||
      p.x - m.ax * r > vw + slack ||
      y + (m.h - m.ay) * r < -slack ||
      y - m.ay * r > vh + slack
    )
      continue;
    modelStats.visible++;
    const focus = sel.has(a.id) || hover === a.id;
    if (z < (focus ? 0.54 : d.inf ? 1.42 : d.b ? 0.95 : 1.03) * (modelEconomy && !focus ? 1.28 : 1)) continue;
    const rank =
      (focus ? 100 : 0) + (d.inf ? 0 : d.b ? 8 : 16) - Math.abs(p.x / vw - 0.5) - Math.abs(y / vh - 0.5);
    actors.push({ a, rank });
  }
  if (!actors.length) return;
  actors.sort((a, b) => b.rank - a.rank);
  const unique = new Map();
  let budget = modelEconomy ? 48000 : 115000;
  for (const item of actors) {
    const a = item.a,
      tile = modelSlot(a);
    if (!tile) continue;
    let tileRef = unique.get(tile.key);
    if (!tileRef) {
      const cost = tile.mesh.total * (tile.casts || D[a.k].air ? 2 : 1);
      if (cost > budget || unique.size >= 30) continue;
      budget -= cost;
      tileRef = tile;
      tile.parts = tile.mesh.parts.map((p) => modelTransform(tile.pose, p));
      if (D[a.k].air) tile.airShadow = { ...tile, key: tile.key + 's', silhouette: true };
      unique.set(tile.key, tile);
    }
    modelTiles.set(a, tileRef);
  }
  const tiles = [...unique.values()].sort((a, b) => b.h0 - a.h0 || b.w0 - a.w0);
  for (const tile of unique.values()) if (tile.airShadow) tiles.push(tile.airShadow);
  if (!tiles.length) return;
  let px = Math.min(modelEconomy ? 3.25 : 6.5, Math.ceil(z * ratio * (modelEconomy ? 3 : 5)) / 4);
  while (!layoutModels(tiles, px)) px *= 0.92;
  modelStats.meshes = modelTiles.size;
  modelStats.poses = unique.size;
  modelStats.density = px;
  try {
    modelGPU.render(tiles);
  } catch (error) {
    console.warn('近景已切换为预渲染', error.message);
    releaseModels(true);
    modelGPU = null;
  }
}
function drawModel(tile, x, y, scale) {
  if (!tile || !modelGPU) return false;
  const { ax, ay, w, h, px } = tile;
  const step = scale / px;
  try {
    ctx.drawImage(
      modelGPU.canvas,
      tile.x,
      tile.y,
      w,
      h,
      x - ax * scale - 2 * step,
      y - ay * scale - 2 * step,
      w * step,
      h * step
    );
    return true;
  } catch (error) {
    // Some Canvas clients expose WebGL but cannot composite it onto 2D.
    console.warn('近景合成不可用', error.message);
    releaseModels(true);
    modelGPU = null;
    return false;
  }
}
function onModel(tile, x, y) {
  const { mesh, ax, ay, w0, h0, lift } = tile;
  if (x < -ax || y < -ay || x > w0 - ax || y > h0 - ay) return false;
  const src = mesh.view;
  for (let i = 0; i < mesh.parts.length; i++) {
    const part = mesh.parts[i];
    if (part.type === 4) continue;
    const t = tile.parts[i],
      a = t.x,
      b = t.y,
      c = t.z;
    if (!part.projected || part.lastPose !== tile.key) {
      const points = (part.projected ??= new Float32Array(2 * part.vertices));
      for (let j = 0; j < part.vertices; j++) {
        const at = part.points + j * 7,
          X = src.getInt16(at, true) / 128,
          Y = src.getInt16(at + 2, true) / 128,
          Z = src.getInt16(at + 4, true) / 128;
        points[j * 2] = X * a[0] + Y * a[1] + Z * a[2] + a[3];
        points[j * 2 + 1] =
          0.5 * (X * b[0] + Y * b[1] + Z * b[2] + b[3]) - lift * (X * c[0] + Y * c[1] + Z * c[2] + c[3]);
      }
      part.lastPose = tile.key;
    }
    const p = part.projected;
    for (let j = part.indices; j < part.indices + part.faces * 7; j += 7) {
      const u = 2 * src.getUint16(j, true),
        v = 2 * src.getUint16(j + 2, true),
        w = 2 * src.getUint16(j + 4, true);
      const ex = p[v] - p[u],
        ey = p[v + 1] - p[u + 1],
        fx = p[w] - p[u],
        fy = p[w + 1] - p[u + 1];
      const dx = x - p[u],
        dy = y - p[u + 1],
        det = ex * fy - ey * fx;
      if (Math.abs(det) < 0.00001) continue;
      const s = (dx * fy - dy * fx) / det;
      if (s < 0 || s > 1) continue;
      const r = (dy * ex - dx * ey) / det;
      if (r >= 0 && s + r <= 1) return true;
    }
  }
  return false;
}
