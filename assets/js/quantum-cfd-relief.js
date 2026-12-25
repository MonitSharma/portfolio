/* The 3D surface of the Quantum CFD page: a pressure field as a glossy relief, in plain WebGL 2.
   Shadows, shade and glow are computed from the field itself. The sparks follow the fluid that
   the pressure moves from cell to cell. Used by quantum-cfd.js. */
window.CfdRelief = (() => {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const HEAD = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D;\n';
  const SCREEN = `${HEAD}out vec2 uv; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

  /* height and slopes, from a smooth spline that passes through the value of every cell */
  const SHAPE = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D coef; uniform float n;
    vec4 w0(float t) { float a = 1. - t; return vec4(a * a * a, 4. - 6. * t * t + 3. * t * t * t, 4. - 6. * a * a + 3. * a * a * a, t * t * t) / 6.; }
    vec4 w1(float t) { float a = 1. - t; return vec4(-a * a, t * (3. * t - 4.), a * (4. - 3. * a), t * t) * .5; }
    int fold(int i) { int m = int(n); return i < 0 ? -i - 1 : i >= m ? 2 * m - 1 - i : i; }
    void main() {
      vec2 p = uv * n - .5, f = floor(p), t = p - f; ivec2 i = ivec2(f);
      vec4 x = w0(t.x), y = w0(t.y), dx = w1(t.x), dy = w1(t.y); vec3 s = vec3(0.);
      for (int b = 0; b < 4; b++) for (int a = 0; a < 4; a++)
        s += texelFetch(coef, ivec2(fold(i.x + a - 1), fold(i.y + b - 1)), 0).r * vec3(x[a] * y[b], dx[a] * y[b], x[a] * dy[b]);
      o = vec4(s.x, s.yz * n, 1.);
    }`;

  /* what each point gives off, how much sky it sees, and whether it sees the lamp */
  const LIGHT = `${HEAD}in vec2 uv; layout(location = 0) out vec4 glow; layout(location = 1) out vec4 seen;
    uniform sampler2D shape, ramp; uniform float lift, fire; uniform vec3 sun;
    float H(vec2 p) { return texture(shape, p).r * lift; }
    void main() {
      float v = texture(shape, uv).r, h = v * lift, lit = 1., t = .006, sky = 0.;
      glow = vec4(texture(ramp, vec2(v * .5 + .5, .5)).rgb * pow(smoothstep(.1, 1., abs(v)), 1.4) * fire, 1.);
      vec2 d = vec2(sun.x, -sun.z); float climb = sun.y / length(d); d = normalize(d);
      for (int i = 0; i < 42; i++) {
        vec2 q = uv + d * t; if (min(q.x, q.y) < 0. || max(q.x, q.y) > 1.) break;
        lit = min(lit, .5 + (h + .003 + climb * t - H(q)) / (t * .5 + .008)); t += .006 + t * .06;
      }
      for (int a = 0; a < 12; a++) {
        float w = (float(a) + .5) * .5236, m = 0.; vec2 k = vec2(cos(w), sin(w));
        for (int s = 1; s < 7; s++) { float r = .34 * pow(float(s) / 6., 1.8); m = max(m, (H(clamp(uv + k * r, 0., 1.)) - h) / r); }
        sky += 1. - m / sqrt(1. + m * m);
      }
      seen = vec4(sky / 12., smoothstep(0., 1., lit), 0., 1.);
    }`;

  /* the dark studio around the scene: two soft windows, seen only as reflections */
  const ROOM = `
    float window(vec3 d, vec3 c, vec3 t, vec2 size, float soft) {
      float f = dot(d, c); if (f <= 0.) return 0.;
      vec2 p = abs(vec2(dot(d, t), dot(d, cross(c, t))) / f) - size;
      return (1. - smoothstep(-soft, soft, p.x)) * (1. - smoothstep(-soft, soft, p.y));
    }
    vec3 room(vec3 d, float soft) {
      vec3 c = mix(vec3(.010, .034, .048), vec3(.004, .012, .018), smoothstep(-.05, .55, d.y));
      c += vec3(.62, .86, 1.) * 1.5 * window(d, normalize(vec3(-.33, .90, -.33)), normalize(vec3(.72, 0., -.69)), vec2(.8, .16), soft);
      return c + vec3(.30, .74, 1.) * 1.8 * window(d, normalize(vec3(.80, .60, -.18)), normalize(vec3(.38, 0., .92)), vec2(.08, .8), soft);
    }`;

  const SOLID = `${HEAD}layout(location = 0) in vec3 at; uniform sampler2D shape; uniform mat4 view; uniform float lift, base, floorSize;
    out vec2 uv; out vec3 world;
    void main() {
      uv = at.xy; float h = textureLod(shape, uv, 0.).r * lift;
      world = floorSize > 0. ? vec3((uv.x - .5) * floorSize, base, (.5 - uv.y) * floorSize) : vec3(uv.x - .5, mix(h, base, at.z), .5 - uv.y);
      gl_Position = view * vec4(world, 1.);
    }`;

  const SURFACE = `${HEAD}${ROOM}
    in vec2 uv; in vec3 world; out vec4 o;
    uniform sampler2D shape, glow, seen, ramp; uniform vec3 eye, sun; uniform vec2 probe; uniform float lift, base, levels, mesh, n, plain, px;
    void main() {
      vec2 gate = abs(mix(eye, world, (base - eye.y) / (world.y - eye.y)).xz); float side = max(gate.x, gate.y), soft = fwidth(side);
      vec4 s = texture(shape, uv); vec2 see = textureLod(seen, uv, 1.5).rg, dx = dFdx(uv), dy = dFdy(uv); float v = s.r;
      vec3 N = normalize(vec3(-s.g * lift, 1., s.b * lift)), V = normalize(eye - world), a = texture(ramp, vec2(v * .5 + .5, .5)).rgb;
      float key = max(dot(N, sun), 0.) * mix(.22, 1., see.y), skim = pow(1. - clamp(dot(N, V), 0., 1.), 5.);
      vec3 c = a * (key * vec3(3.4, 3.1, 2.7) + see.x * see.x * mix(vec3(.05, .09, .11), vec3(.19, .28, .34), N.y * .5 + .5));
      c += (a + .004) * textureLod(glow, uv, 4.).rgb * 1.2;
      c += room(reflect(-V, N), .30) * (.045 + .7 * skim) * mix(.2, 1., see.x);
      c += texture(glow, uv).rgb * .55;
      c = mix(c, a * 1.15, plain);
      float w = max((abs(dot(s.gb, dx)) + abs(dot(s.gb, dy))) * px, 1e-6);
      vec2 e = abs(fract(uv * n - .5) - .5) / n / ((abs(dx) + abs(dy)) * px + 1e-7);
      c *= 1. - mesh * (1. - smoothstep(.2, 1.1, min(e.x, e.y))) * (1. - smoothstep(.12, .34, n * px * max(length(dx), length(dy)))) * (1. - plain);
      float line = 1. - smoothstep(.3, 1.15, abs(fract(v * levels - .5) - .5) / levels / w);
      c += (a * 1.1 + vec3(.05, .075, .085)) * line * .6 * smoothstep(2e-5, 2e-4, w);
      vec2 rim = max(min(uv, 1. - uv), 0.) / ((abs(dx) + abs(dy)) * px + 1e-7);                       // a bright cut edge
      c += (a * 1.6 + vec3(.05, .09, .11)) * exp(-min(rim.x, rim.y) * .9) * (1. - plain);
      float same = abs(v - probe.x) / w;
      c += (a * 1.6 + .5) * probe.y * (exp(-same * same * .6) + .14 * exp(-same * .3));
      if (world.y < base && side > .5 - soft) discard;                                           // the valley is deeper than the block: the floor around the block hides it
      o = vec4(c, 1.);
    }`;

  /* the block below the surface: dark glass with the glow of the field inside */
  const WALL = `${HEAD}${ROOM}in vec2 uv; in vec3 world; out vec4 o; uniform sampler2D shape, ramp, glow; uniform vec3 eye, N; uniform float lift, base, plain, px;
    void main() {
      float v = texture(shape, uv).r, below = max(v * lift - world.y, 0.); vec3 V = normalize(world - eye), d = refract(V, N, .72);
      vec3 a = texture(ramp, vec2(v * .5 + .5, .5)).rgb, c = vec3(0.); float through = 1., start = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584))));
      vec3 ends = (sign(d) * .5 - world) / d; float dt = min(min(ends.x, ends.z), d.y < 0. ? (base - world.y) / d.y : 9.) / 22.;
      for (int i = 0; i < 22; i++) {                         // the glow of the field, seen through the glass
        vec3 p = world + d * (float(i) + start) * dt; vec2 u = vec2(p.x + .5, .5 - p.z);
        float deep = textureLod(shape, u, 0.).r * lift - p.y;
        c += through * textureLod(glow, u, 2.5).rgb * exp(-max(deep, 0.) * 5.5) * smoothstep(-.02, .0, deep) * dt * 12.; through *= exp(-dt * .9);
      }
      c += textureLod(glow, uv - vec2(N.x, -N.z) * .22, 4.).rgb * .30 * exp(-below * 4.);
      c += vec3(.0045, .0155, .0225) * (.4 + .6 * exp(-below * 7.));
      c += a * .5 * exp(-below * 26.) + (a * 1.8 + vec3(.06, .1, .12)) * exp(-below * 190.);
      c += room(reflect(V, N), .3) * (.05 + .95 * pow(1. - clamp(dot(N, -V), 0., 1.), 5.));
      float along = dot(world, N.zyx), near = max(.5 - abs(along), 0.) / (fwidth(along) * px + 1e-6), foot = max(world.y - base, 0.) / (fwidth(world.y) * px + 1e-6);
      c = c * (.45 + .55 * smoothstep(0., .2, world.y - base)) + vec3(.030, .085, .110) * (exp(-near * .8) + .6 * exp(-foot * .8));
      o = vec4(c, 1.) * (1. - plain);
    }`;

  const FLOOR = `${HEAD}in vec3 world; out vec4 o; uniform sampler2D glow; uniform vec4 lamp[16]; uniform vec3 eye, tone[16]; uniform float base, plain, px, glass;
    void main() {
      vec2 p = world.xz; float away = length(max(abs(p) - .5, 0.)), r = length(p); vec3 c = vec3(0.);
      for (int i = 0; i < 16; i++) {                         // light that leaves the glass and lands on the floor
        vec3 to = lamp[i].xyz - world; float far = length(to), inside; vec3 d = to / far;
        vec2 t = min((-.5 - p) / d.xz, (.5 - p) / d.xz); inside = far - clamp(max(t.x, t.y), 0., far);
        c += tone[i] * d.y / (far * far + .02) * exp(-inside * 5. * glass);
      }
      vec3 R = reflect(normalize(world - eye), vec3(0., 1., 0.));
      vec2 lo = min((-.5 - p) / R.xz, (.5 - p) / R.xz), hi = max((-.5 - p) / R.xz, (.5 - p) / R.xz); float t = max(lo.x, lo.y);
      if (glass * t > 0. && t < min(hi.x, hi.y)) {           // and a soft mirror image of the walls
        vec3 hit = world + R * t; vec2 u = mix(clamp(vec2(hit.x + .5, .5 - hit.z), 0., 1.), vec2(.5), .12);
        c += (textureLod(glow, u, 3.5).rgb * .8 + vec3(.004, .014, .02)) * exp(-(hit.y - base) * 6. - away * 2.5) * (.10 + .8 * pow(1. - R.y, 4.));
      }
      vec2 f = fwidth(p * 5.) * px, k = .5 - abs(fract(p * 5.) - .5);
      float plus = max((1. - smoothstep(0., 1., k.x / f.x)) * step(k.y, .04), (1. - smoothstep(0., 1., k.y / f.y)) * step(k.x, .04));
      c += vec3(.03, .10, .13) * plus * (1. - smoothstep(.5, 1.35, r));
      float dark = glass > 0. ? (1. - smoothstep(0., .24, away)) * .72 : (1. - smoothstep(-.35, .45, max(abs(p.x), abs(p.y)) - .5)) * .5;
      o = vec4(c, dark) * (1. - smoothstep(.7, 3.2, r)) * (1. - plain);
    }`;

  const BACKDROP = `${HEAD}in vec2 uv; out vec4 o; uniform vec2 size, heart; uniform float time;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
    float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
    void main() {
      vec2 p = (uv - heart) * vec2(size.x / size.y, 1.); float r = length((p - vec2(.05, .22)) * vec2(.72, 1.));
      float haze = noise(p * 2.1 + vec2(time * .02, 0.)) * .6 + noise(p * 4.7 - vec2(time * .03, time * .01)) * .4;
      vec3 c = mix(vec3(.0165, .058, .084), vec3(.0040, .0135, .0205), smoothstep(0., 1.05, r));
      o = vec4(c * (.82 + .36 * haze), 1.);
    }`;

  /* the sliding lid: a belt of arrows above the far wall */
  const RAIL = `${HEAD}uniform mat4 view; uniform float high; out vec2 at; void main() { at = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = view * vec4(at.x * 1.04 - .52, high, -.53 - .075 * at.y, 1.); }`;
  const BELT = `${HEAD}in vec2 at; out vec4 o; uniform float time, plain;
    void main() {
      float bend = abs(at.y - .5), c = fract(at.x * 13. + bend * 1.3 - time * .75), w = fwidth(at.x * 13.) + .02;
      float mark = smoothstep(0., w, c) * (1. - smoothstep(.26, .26 + w, c)) * (1. - smoothstep(.30, .36, bend)), rim = exp(-(.5 - bend) * 34.);
      o = vec4(vec3(.42, .86, 1.) * (mark * .62 + rim * .30 + .035), .0) * smoothstep(0., .16, at.x) * (1. - smoothstep(.84, 1., at.x)) * (1. - plain);
    }`;

  const SPARK = `${HEAD}layout(location = 0) in vec4 path; layout(location = 1) in vec2 power; uniform sampler2D shape, ramp; uniform mat4 view; uniform vec3 eye; uniform vec2 size; uniform float lift, base, wide;
    out float across, strength; out vec3 tone;
    float open(vec2 p, float v) { vec3 w = vec3(p.x - .5, v * lift + .010, .5 - p.y); vec2 gate = abs(mix(eye, w, (base - eye.y) / (w.y - eye.y)).xz); return w.y < base && max(gate.x, gate.y) > .46 ? 0. : 1.; }
    vec4 place(vec2 p, out float v) { v = textureLod(shape, p, 0.).r; return view * vec4(p.x - .5, v * lift + .010, .5 - p.y, 1.); }
    void main() {
      float va, vb; vec4 a = place(path.xy, va), b = place(path.zw, vb); vec2 A = a.xy / a.w * size, B = b.xy / b.w * size, d = B - A;
      float len = length(d), t = float(gl_VertexID >> 1); across = float(gl_VertexID & 1) * 2. - 1.; d = len > 1e-4 ? d / len : vec2(1., 0.);
      vec4 c = mix(a, b, t); strength = mix(power.x, power.y, t) * open(path.xy, va) * open(path.zw, vb); float thin = wide * (.45 + .75 * strength), w = max(thin, 1.2); strength *= thin / w;
      gl_Position = vec4((mix(A, B, t) + vec2(-d.y, d.x) * across * w) / size * c.w, c.z, c.w);
      tone = texture(ramp, vec2(mix(va, vb, t) * .5 + .5, .5)).rgb * 1.5 + vec3(.13, .20, .23);
    }`;
  const SPARKLE = `${HEAD}in float across, strength; in vec3 tone; out vec4 o; void main() { o = vec4(tone * strength * exp(-across * across * 3.2), 0.); }`;

  const ROD = `${HEAD}layout(location = 0) in vec4 from; layout(location = 1) in vec3 to; layout(location = 2) in vec3 tint; uniform mat4 view; uniform vec2 size; uniform float px;
    out vec2 p; out float len, wide; out vec3 tone;
    void main() {
      vec4 A = view * vec4(from.xyz, 1.), B = view * vec4(to, 1.); vec2 a = A.xy / A.w * size, b = B.xy / B.w * size, d = b - a;
      len = length(d); d = len > 1e-4 ? d / len : vec2(1., 0.); wide = from.w * px; tone = tint;
      float t = float(gl_VertexID >> 1), s = float(gl_VertexID & 1) * 2. - 1., r = wide + 1.5;
      p = vec2(mix(-r, len + r, t), s * r);
      gl_Position = vec4((a + d * p.x + vec2(-d.y, d.x) * p.y) / size, mix(A.z / A.w, B.z / B.w, t), 1.);
    }`;
  const RODS = `${HEAD}in vec2 p; in float len, wide; in vec3 tone; out vec4 o; void main() { o = vec4(tone, 1.) * (1. - smoothstep(-.7, .7, length(vec2(p.x - clamp(p.x, 0., len), p.y)) - wide)); }`;

  /* glow around bright parts: shrink the picture step by step, then add the steps up again */
  const DOWN = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D source; uniform vec2 texel; uniform float first;
    vec3 s(float x, float y) { vec3 c = clamp(texture(source, uv + texel * vec2(x, y)).rgb, 0., 40.); return first > 0. ? c * smoothstep(.45, 1.6, max(c.r, max(c.g, c.b))) / (1. + .25 * max(c.r, max(c.g, c.b))) : c; }
    void main() { o = vec4(s(0., 0.) * .125 + (s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.)) * .125 + (s(-2., 0.) + s(2., 0.) + s(0., -2.) + s(0., 2.)) * .0625 + (s(-2., -2.) + s(2., -2.) + s(-2., 2.) + s(2., 2.)) * .03125, 1.); }`;
  const UP = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D source; uniform vec2 texel;
    void main() { vec4 c = vec4(0.); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) c += texture(source, uv + texel * vec2(x, y)) * float((2 - abs(x)) * (2 - abs(y))); o = c / 16.; }`;
  const FINAL = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D source, bloom; uniform float shine;
    vec3 film(vec3 x) { return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    void main() {
      vec3 s = texture(source, uv).rgb, c = pow(film(s + texture(bloom, uv).rgb * shine / (1. + 1.4 * dot(s, vec3(.25, .65, .1)))), vec3(.4545));
      float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) - .5;
      o = vec4(c + grain / 170., 1.);
    }`;

  const UNITS = { coef: 0, shape: 1, glow: 2, seen: 3, ramp: 4, source: 5, bloom: 6 };

  /* spline coefficients, so that the smooth surface passes exactly through the cell values */
  function spline(field, n) {
    const z = Math.sqrt(3) - 2, c = Float32Array.from(field);
    const line = (start, step) => {
      let sum = c[start], k = z;
      for (let i = 0; i < 16; i++, k *= z) sum += k * c[start + i * step];
      c[start] = sum;
      for (let i = 1; i < n; i++) c[start + i * step] += z * c[start + (i - 1) * step];
      c[start + (n - 1) * step] *= z / (z - 1);
      for (let i = n - 2; i >= 0; i--) c[start + i * step] = z * (c[start + (i + 1) * step] - c[start + i * step]);
    };
    for (let i = 0; i < n; i++) line(i * n, 1);
    for (let i = 0; i < n; i++) line(i, n);
    for (let i = 0; i < c.length; i++) c[i] *= 36;
    return c;
  }

  /* sparks that ride on the fluid moved by the pressure */
  class Sparks {
    constructor({ count = 360, trail = 26, gap = .06, pace = .13, sources }) {
      Object.assign(this, { count, trail, gap, pace, since: 0 });
      let sum = 0;
      this.pick = sources && Float32Array.from(sources, v => sum += Math.sqrt(Math.max(0, v)));
      this.at = new Float32Array(2 * count * (trail + 1)); this.age = new Float32Array(count); this.life = new Float32Array(count); this.heat = new Float32Array(count);
      this.data = new Float32Array(6 * count * trail);
      for (let i = 0; i < count; i++) { this.born(i); this.age[i] = Math.random() * this.life[i]; }
    }
    born(i) {
      let x = Math.random(), y = Math.random();
      if (this.pick && Math.random() < .3) {
        const n = Math.sqrt(this.pick.length), r = Math.random() * this.pick.at(-1);
        let lo = 0, hi = this.pick.length - 1;
        while (lo < hi) { const m = lo + hi >> 1; if (this.pick[m] < r) lo = m + 1; else hi = m; }
        x = (lo % n + Math.random()) / n; y = ((lo / n | 0) + Math.random()) / n;
      }
      for (let k = 0, o = 2 * i * (this.trail + 1); k <= this.trail; k++) { this.at[o + 2 * k] = x; this.at[o + 2 * k + 1] = y; }
      this.age[i] = 0; this.life[i] = 3 + 4 * Math.random(); this.heat[i] = 0;
    }
    step(dt, { n, u, v, top }) {
      const { at, trail } = this, row = 2 * (trail + 1);
      this.since += dt;
      const shift = this.since >= this.gap;
      if (shift) this.since %= this.gap;
      for (let i = 0; i < this.count; i++) {
        const o = i * row;
        if (shift) at.copyWithin(o + 2, o, o + row - 2);
        const px = clamp(at[o] * n - .5, 0, n - 1.001), py = clamp(at[o + 1] * n - .5, 0, n - 1.001), a = px | 0, b = py | 0, s = px - a, t = py - b, k = b * n + a;
        const mix = f => (1 - t) * ((1 - s) * f[k] + s * f[k + 1]) + t * ((1 - s) * f[k + n] + s * f[k + n + 1]);
        const x = mix(u), y = mix(v), size = Math.hypot(x, y) || 1e-12, speed = Math.min(1, (size / top) ** .3), tilt = 1 / Math.hypot(1, 9 * size / top);
        const go = (.5 + .5 * speed) * tilt * this.pace * dt / size;
        at[o] = clamp(at[o] + x * go, .001, .999); at[o + 1] = clamp(at[o + 1] + y * go, .001, .999);
        this.age[i] += dt; this.heat[i] = speed;
        if (this.age[i] > this.life[i]) this.born(i);
      }
    }
    pack(gain) {
      const { at, data, trail, count } = this, late = this.since / this.gap, row = 2 * (trail + 1);
      let p = 0;
      for (let i = 0; i < count; i++) {
        const o = i * row, bright = gain * this.heat[i] * Math.min(1, 2.4 * Math.sin(Math.PI * this.age[i] / this.life[i]));
        for (let k = 0; k < trail; k++) {
          const q = o + 2 * k;
          data[p++] = at[q]; data[p++] = at[q + 1]; data[p++] = at[q + 2]; data[p++] = at[q + 3];
          data[p++] = bright * (k ? 1 - (k - 1 + late) / trail : 1) ** 1.6; data[p++] = bright * Math.max(0, 1 - (k + late) / trail) ** 1.6;
        }
      }
      return data;
    }
  }

  return class Relief {
    constructor(canvas, options) {
      Object.assign(this, { canvas, n: 64, yaw: -.62, pitch: .6, close: 1, lift: .4, base: -.3, levels: 9, mesh: .2, distance: 3.1, zoom: 3.2, raise: 0, plain: 0, shine: .4, fire: 1, sun: [.62, .56, -.55], heart: [0, 0, 0],
        sway: [0, 0], probe: [0, 0], sheet: false, focus: null, rods: null, sparks: null, gain: 0, lid: 0, time: 0, live: false, onDraw: null }, options);
      this.field = new Float32Array(this.n * this.n); this.stale = true; this.scale = 1;
      canvas.addEventListener('webglcontextlost', e => e.preventDefault());
      canvas.addEventListener('webglcontextrestored', () => { if (this.setup()) this.request(); });
      this.ok = this.setup();
      new ResizeObserver(() => { this.box = null; this.request(); }).observe(canvas);
    }

    program(vertex, fragment) {
      const { gl } = this, id = gl.createProgram(), at = {};
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(id, s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(s));
      }
      gl.linkProgram(id);
      if (!gl.getProgramParameter(id, gl.LINK_STATUS)) { if (!gl.isContextLost()) console.error(gl.getProgramInfoLog(id)); return this.failed = true; }
      gl.useProgram(id);
      for (let i = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS); i--;) {
        const { name, type } = gl.getActiveUniform(id, i), where = gl.getUniformLocation(id, name);
        if (name in UNITS) gl.uniform1i(where, UNITS[name]);
        else at[name.replace('[0]', '')] = type === gl.FLOAT ? v => gl.uniform1f(where, v) : type === gl.FLOAT_MAT4 ? v => gl.uniformMatrix4fv(where, false, v) : v => gl[`uniform${{ [gl.FLOAT_VEC2]: 2, [gl.FLOAT_VEC3]: 3, [gl.FLOAT_VEC4]: 4 }[type]}fv`](where, v);
      }
      return values => {
        gl.useProgram(id);
        for (const k in at) if (k in values) at[k](values[k]);
      };
    }
    texture(unit, w, h, format, { mips = 1, near = false } = {}) {
      const { gl } = this, tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, mips, format, w, h);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, near ? gl.NEAREST : mips > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, near ? gl.NEAREST : gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return tex;
    }
    target(...textures) {
      const { gl } = this, fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
      gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      return fbo;
    }
    setup() {
      const gl = this.gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false });
      if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return false;
      const make = (v, f) => this.program(v, f);
      this.run = { shape: make(SCREEN, SHAPE), light: make(SCREEN, LIGHT), surface: make(SOLID, SURFACE), wall: make(SOLID, WALL), floor: make(SOLID, FLOOR), backdrop: make(SCREEN, BACKDROP), belt: make(RAIL, BELT), spark: make(SPARK, SPARKLE), rod: make(ROD, RODS), down: make(SCREEN, DOWN), up: make(SCREEN, UP), final: make(SCREEN, FINAL) };
      if (this.failed) return false;
      const { n } = this, fine = this.fine = matchMedia('(max-width: 680px)').matches ? 256 : 512, soft = this.soft = fine / 2;
      this.texture(UNITS.coef, n, n, gl.R32F, { near: true });
      const shape = this.texture(UNITS.shape, fine, fine, gl.RGBA16F), glow = this.glow = this.texture(UNITS.glow, soft, soft, gl.RGBA16F, { mips: Math.log2(soft) + 1 }), seen = this.texture(UNITS.seen, soft, soft, gl.RGBA8, { mips: 4 });
      this.shapeTarget = this.target(shape); this.lightTarget = this.target(glow, seen);
      this.texture(UNITS.ramp, 1024, 1, gl.SRGB8_ALPHA8);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(this.lut.buffer));

      const G = 220, points = [], order = [];
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) points.push(i / (G - 1), j / (G - 1), 0);
      for (let j = 0; j < G - 1; j++) for (let i = 0; i < G - 1; i++) { const a = j * G + i; order.push(a, a + 1, a + G, a + 1, a + G + 1, a + G); }
      this.top = order.length;
      for (const side of [t => [t, 0], t => [1, t], t => [t, 1], t => [0, t]]) for (let i = 0; i < G; i++) {
        const a = points.length / 3, [u, v] = side(i / (G - 1));
        points.push(u, v, 0, u, v, 1);
        if (i < G - 1) order.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      this.side = (order.length - this.top) / 4;
      const a = points.length / 3;
      points.push(0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0); order.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      this.solid = gl.createVertexArray(); gl.bindVertexArray(this.solid);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(order), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      if (this.sparks) {
        this.lines = gl.createVertexArray(); gl.bindVertexArray(this.lines);
        this.lineData = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.lineData); gl.bufferData(gl.ARRAY_BUFFER, this.sparks.data.byteLength, gl.DYNAMIC_DRAW);
        [[0, 4, 0], [1, 2, 16]].forEach(([i, size, offset]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 24, offset); gl.vertexAttribDivisor(i, 1); });
      }
      this.bars = gl.createVertexArray(); gl.bindVertexArray(this.bars);
      this.barData = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.barData);
      [[0, 4, 0], [1, 3, 16], [2, 3, 28]].forEach(([i, size, offset]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 40, offset); gl.vertexAttribDivisor(i, 1); });
      this.empty = gl.createVertexArray();
      this.screen = null; this.stale = true;
      return true;
    }
    /* buffers with the size of the canvas */
    size(W, H) {
      const { gl } = this, most = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES), samples = Math.min(4, most?.[0] ?? 0);
      if (this.screen) { this.screen.textures.forEach(t => gl.deleteTexture(t)); this.screen.buffers.forEach(b => gl.deleteRenderbuffer(b)); this.screen.targets.forEach(f => gl.deleteFramebuffer(f)); }
      const buffer = format => { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, W, H); return b; };
      const colour = buffer(gl.RGBA16F), depth = buffer(gl.DEPTH_COMPONENT24), scene = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      const flat = this.texture(UNITS.source, W, H, gl.RGBA16F), steps = [];
      for (let k = 1; k < 7; k++) {
        const w = Math.max(2, W >> k), h = Math.max(2, H >> k), tex = this.texture(UNITS.bloom, w, h, gl.RGBA16F);
        steps.push({ w, h, tex, fbo: this.target(tex) });
      }
      this.screen = { W, H, scene, flat, flatTarget: this.target(flat), steps, textures: [flat, ...steps.map(s => s.tex)], buffers: [colour, depth], targets: [scene, ...steps.map(s => s.fbo)] };
      this.screen.targets.push(this.screen.flatTarget);
      this.canvas.width = W; this.canvas.height = H;
    }

    show(field) { this.field = field; this.stale = true; this.request(); }
    turn(yaw, pitch) { this.onTurn?.(); this.yaw += yaw; this.pitch = clamp(this.pitch + pitch, .12, 1.5708); this.onTurned?.(); this.request(); }
    request() { if (this.ok) this.frame ??= requestAnimationFrame(now => this.tick(now)); }
    play(on) { this.live = on && !this.rough; if (on) { this.last = 0; this.request(); } }
    tick(now) {
      this.frame = null;
      const gone = this.last ? now - this.last : 16; this.last = now;
      if (this.live) {
        const dt = Math.min(gone / 1000, .05);
        this.time += dt; this.onTick?.(dt);
        if (this.sparks && this.flow) this.sparks.step(dt, this.flow);
        this.steady(gone);
      }
      this.draw();
      if (this.live) this.request();
      else if (this.rough < 1) {                             // quick frames while something changes, then a sharp one
        clearTimeout(this.later);
        this.later = setTimeout(() => { this.scale = 1; this.draw(); this.scale = this.rough; }, 300);
      }
    }
    /* Fewer pixels when the graphics chip cannot keep up, and a still picture when that is not enough.
       Some phones cap the frame rate to save power: there fewer pixels change nothing, and all of them return. */
    steady(ms) {
      this.awake = (this.awake ?? 0) + ms;
      if (this.settled || this.awake < 500) return;
      const list = this.pace ??= [];
      list.push(ms);
      if (list.length < 5 || list.reduce((a, b) => a + b) < 1200) return;
      const m = list.sort((a, b) => a - b)[list.length >> 1], helped = !this.tried || m < .85 * this.tried.m;
      this.pace = null;
      if (m < 25) return;
      if (helped && this.scale > .4) { this.tried = { m, scale: this.scale }; this.scale = Math.max(.4, this.scale * clamp(Math.sqrt(18 / m), .4, .85)); return; }
      this.settled = true;
      if (!helped) this.scale = this.tried.scale;
      if (m > 45) { this.rough = this.scale; this.live = false; this.onRest?.(); }
    }

    /* the lens looks at the focus box, wherever the layout puts it */
    lens() {
      if (!this.box) {
        const c = this.canvas.getBoundingClientRect(), f = (this.focus ?? this.canvas).getBoundingClientRect();
        this.box = { w: c.width, h: c.height, x: (2 * f.left + f.width - 2 * c.left) / c.width - 1, y: 1 - (2 * f.top + f.height - 2 * c.top) / c.height, wide: f.width / c.width, tall: f.height / c.height, narrow: Math.min(1, f.width / f.height / 1.02) };
      }
      const { w, h, x, y, tall, narrow } = this.box, fy = this.zoom * this.close * tall * narrow;
      return { w, h, fy, fx: fy * h / w, x, y: y + this.raise * tall };
    }
    camera() {
      const yaw = this.yaw + this.sway[0], pitch = clamp(this.pitch + this.sway[1], .08, 1.5708), [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
      const right = [cy, 0, sy], up = [sp * sy, cp, -sp * cy], back = [-sy * cp, sp, cy * cp], t = this.heart, dot = a => a[0] * t[0] + a[1] * t[1] + a[2] * t[2];
      return { right, up, back, lens: this.lens(), D: this.distance + dot(back), dot, eye: back.map((v, i) => t[i] + v * this.distance) };
    }
    matrix({ right, up, back, lens: { fx, fy, x, y }, D, dot }) {
      const [near, far] = [.4, 14], A = (far + near) / (far - near), B = -2 * far * near / (far - near), m = new Float32Array(16);
      for (let j = 0; j < 3; j++) m.set([fx * right[j] - x * back[j], fy * up[j] - y * back[j], -A * back[j], -back[j]], 4 * j);
      m.set([-fx * dot(right) + x * D, -fy * dot(up) + y * D, A * D + B, D], 12);
      return m;
    }
    /* where a point of the relief lands on the canvas, in CSS pixels */
    project(u, v, height) {
      const { right, up, back, lens: { w, h, fx, fy, x, y }, D, dot } = this.view ??= this.camera(), p = [u - .5, height, .5 - v], at = a => a[0] * p[0] + a[1] * p[1] + a[2] * p[2], d = D - at(back);
      return [w * (1 + fx * (at(right) - dot(right)) / d + x) / 2, h * (1 - fy * (at(up) - dot(up)) / d - y) / 2];
    }
    /* the part of the canvas that belongs to the picture: left, top, right, bottom */
    area() {
      this.lens();
      const { w, h, x, y, wide, tall } = this.box;
      return [(1 + x - wide) * w / 2, (1 - y - tall) * h / 2, (1 + x + wide) * w / 2, (1 - y + tall) * h / 2];
    }
    /* step back until all these points are inside that area; each point is u, v, height and the free space it needs above */
    fit(points) {
      this.view = null;
      const [left, top, right, bottom] = this.area(), { w, h, x, y } = this.lens(), cx = w * (1 + x) / 2, cy = h * (1 - y) / 2; let s = 1;
      for (const [u, v, height, above = 6] of points) {
        const [px, py] = this.project(u, v, height);
        s = Math.min(s, px < cx ? (cx - left - 6) / (cx - px) : (right - 6 - cx) / (px - cx), py < cy ? (cy - top - above) / (cy - py) : (bottom - 6 - cy) / (py - cy));
      }
      this.view = null; this.close *= s;
    }
    value(u, v) {
      const { n, field } = this, x = clamp(u * n - .5, 0, n - 1.001), y = clamp(v * n - .5, 0, n - 1.001), a = x | 0, b = y | 0, s = x - a, t = y - b, k = b * n + a;
      return (1 - t) * ((1 - s) * field[k] + s * field[k + 1]) + t * ((1 - s) * field[k + n] + s * field[k + n + 1]);
    }
    seen(u, v) {
      const { eye } = this.view ??= this.camera(), p = [u - .5, this.value(u, v) * this.lift + .012, .5 - v], d = eye.map((e, i) => e - p[i]), far = Math.hypot(...d);
      for (let t = .02; t < 1.2; t += .02) {
        const x = p[0] + d[0] / far * t + .5, y = .5 - p[2] - d[2] / far * t;
        if (x < 0 || y < 0 || x > 1 || y > 1) return true;
        if (this.value(x, y) * this.lift > p[1] + d[1] / far * t) return false;
      }
      return true;
    }
    /* the point of the surface under the pointer, or null */
    touch(px, py) {
      const { right, up, back, eye, lens: { w, h, fx, fy, x, y } } = this.view ??= this.camera(), a = (2 * px / w - 1 - x) / fx, b = (1 - 2 * py / h - y) / fy, dir = right.map((v, i) => a * v + b * up[i] - back[i]);
      const at = d => { const u = eye[0] + d * dir[0] + .5, v = .5 - eye[2] - d * dir[2]; return u < 0 || v < 0 || u > 1 || v > 1 ? null : { u, v, over: eye[1] + d * dir[1] - this.value(u, v) * this.lift }; };
      for (let d = this.distance - .95, last = null; d < this.distance + .95; d += .012) {
        const now = at(d);
        if (now && now.over <= 0) {
          if (!last) return null;
          let lo = d - .012, hi = d;
          for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, p = at(m); if (p && p.over <= 0) hi = m; else lo = m; }
          return at(hi);
        }
        last = now;
      }
      return null;
    }

    bake() {
      const { gl, n, fine, soft, lift, sun, fire, sheet } = this;
      gl.bindVertexArray(this.empty); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.activeTexture(gl.TEXTURE0 + UNITS.coef); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RED, gl.FLOAT, spline(this.field, n));
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shapeTarget); gl.viewport(0, 0, fine, fine); this.run.shape({ n }); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.lightTarget); gl.viewport(0, 0, soft, soft); this.run.light({ lift, sun, fire: this.fire }); gl.drawArrays(gl.TRIANGLES, 0, 3);
      for (const unit of [UNITS.glow, UNITS.seen]) { gl.activeTexture(gl.TEXTURE0 + unit); gl.generateMipmap(gl.TEXTURE_2D); }
      /* the glow as 16 lamps, for the light on the floor */
      const lamp = this.lamp = new Float32Array(64), tone = this.tone = new Float32Array(48), sum = new Float32Array(16), light = this.linear ??= Float32Array.from({ length: 3072 }, (_, i) => ((this.lut[i / 3 | 0] >>> 8 * (i % 3) & 255) / 255) ** 2.2);
      for (let i = 0; i < n * n; i++) {
        const x = i % n, y = i / n | 0, k = (4 * y / n | 0) * 4 + (4 * x / n | 0), v = this.field[i], s = clamp((Math.abs(v) - .1) / .9, 0, 1), g = (s * s * (3 - 2 * s)) ** 1.4, c = 3 * clamp(Math.round((v + 1) * 511.5), 0, 1023);
        sum[k] += g; lamp[4 * k] += g * ((x + .5) / n - .5); lamp[4 * k + 1] += g * v * lift * (sheet ? 1 : .6); lamp[4 * k + 2] += g * (.5 - (y + .5) / n);
        for (let j = 0; j < 3; j++) tone[3 * k + j] += light[c + j] * g * fire * 3.2 / (n * n);
      }
      for (let k = 0; k < 16; k++) for (let j = 0; j < 3; j++) lamp[4 * k + j] /= sum[k] || 1;
      this.stale = false; this.baked = lift;
    }
    draw() {
      const { canvas, gl, n } = this;
      if (!canvas.clientWidth || gl.isContextLost()) return;
      const dense = clamp(devicePixelRatio, 1.5, 2), px = this.scale * Math.min(dense, Math.sqrt(3.2e6 / (canvas.clientWidth * canvas.clientHeight))), W = Math.round(canvas.clientWidth * px), H = Math.round(canvas.clientHeight * px);
      if (this.screen?.W !== W || this.screen.H !== H) this.size(W, H);
      if (this.stale || this.baked !== this.lift) this.bake();
      const cam = this.view = this.camera(), view = this.matrix(cam), { screen } = this;
      const sun = this.unit ??= (l => this.sun.map(v => v / l))(Math.hypot(...this.sun));
      const all = { view, eye: cam.eye, sun, n, lift: this.lift, base: this.base, levels: this.levels, mesh: this.mesh, plain: this.plain, probe: this.probe, px, floorSize: 0, time: this.time, lamp: this.lamp, tone: this.tone, high: this.lid, glass: +!this.sheet, size: [W / 2, H / 2] };
      gl.bindFramebuffer(gl.FRAMEBUFFER, screen.scene); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(this.empty); this.run.backdrop({ ...all, size: [W, H], heart: [cam.lens.x * .5 + .5, cam.lens.y * .5 + .5] }); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(this.solid);
      const part = (count, start) => gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 4 * start);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); this.run.floor({ ...all, floorSize: 7 }); part(6, this.top + 4 * this.side);
      gl.disable(gl.BLEND); gl.depthMask(true); this.run.surface(all); part(this.top, 0);
      if (!this.sheet) {
        gl.enable(gl.BLEND); gl.depthMask(false); this.run.wall(all);
        [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]].forEach((N, k) => { if (cam.eye[0] * N[0] + cam.eye[2] * N[2] > .5) { this.run.wall({ N }); part(this.side, this.top + k * this.side); } });
      }
      if (this.rods?.length) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.bindVertexArray(this.bars);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.barData); gl.bufferData(gl.ARRAY_BUFFER, this.rods, gl.DYNAMIC_DRAW);
        this.run.rod(all); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.rods.length / 10);
      }
      if (this.lid) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(this.empty); this.run.belt(all); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      if (this.sparks && this.gain > .01) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(this.lines);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.lineData); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.sparks.pack(this.gain));
        this.run.spark({ ...all, wide: px }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.sparks.count * this.sparks.trail);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, screen.scene); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, screen.flatTarget); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);

      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.empty); gl.activeTexture(gl.TEXTURE0 + UNITS.source);
      const pass = (to, from) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo); gl.viewport(0, 0, to.w, to.h); gl.bindTexture(gl.TEXTURE_2D, from); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      screen.steps.forEach((s, i) => { const from = screen.steps[i - 1]; this.run.down({ texel: from ? [1 / from.w, 1 / from.h] : [1 / W, 1 / H], first: i ? 0 : 1 }); pass(s, from ? from.tex : screen.flat); });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = screen.steps.length - 1; i; i--) { const s = screen.steps[i]; this.run.up({ texel: [1 / s.w, 1 / s.h] }); pass(screen.steps[i - 1], s.tex); }
      gl.disable(gl.BLEND);
      gl.activeTexture(gl.TEXTURE0 + UNITS.bloom); gl.bindTexture(gl.TEXTURE_2D, screen.steps[0].tex); gl.activeTexture(gl.TEXTURE0 + UNITS.source);
      this.run.final({ shine: this.shine * (1 - this.plain) }); pass({ fbo: null, w: W, h: H }, screen.flat);
      this.onDraw?.();
      if (!this.shown) { this.shown = true; canvas.classList.add('is-on'); }
    }
    static Sparks = Sparks;
  };
})();
