// Adapted from Vanta FOG (Teng Bao, original effect by Patricio Gonzalez Vivo).
// https://github.com/tengbao/vanta/blob/master/src/vanta.fog.js
// MIT notice in public/assets/vanta-LICENSE.txt. Only the horizontal offset varies.
const fragment = `
precision highp float;
uniform vec2 resolution;
uniform float offset;

float random (in vec2 _st) {
  return fract(sin(dot(_st.xy,
                     vec2(0.129898,0.78233)))*
        437.585453123);
}

// Based on Morgan McGuire @morgan3d
// https://www.shadertoy.com/view/4dS3Wd
float noise (in vec2 _st) {
  vec2 i = floor(_st);
  vec2 f = fract(_st);

  // Four corners in 2D of a tile
  float a = random(i);
  float b = random(i + vec2(1.0, 0.0));
  float c = random(i + vec2(0.0, 1.0));
  float d = random(i + vec2(1.0, 1.0));

  vec2 u = f * f * (3.0 - 2.0 * f);

  return mix(a, b, u.x) +
          (c - a)* u.y * (1.0 - u.x) +
          (d - b) * u.x * u.y;
}

#define NUM_OCTAVES 4

float fbm ( in vec2 _st) {
  float v = 0.0;
  float a = .77;
  vec2 shift = vec2(100.0);
  // Rotate to reduce axial bias
  mat2 rot = mat2(cos(0.5), sin(0.5),
                  -sin(0.5), cos(0.50));
  for (int i = 0; i < NUM_OCTAVES; ++i) {
      v += a * noise(_st);
      _st = rot * _st * 2.0 + shift;
      a *= (1. - .77);
  }
  return v;
}

void main() {
  vec2 st = gl_FragCoord.xy / resolution.y * 4.2;
  st.x = st.x * .7 - offset;
  vec2 q = vec2(fbm(st), fbm(st + vec2(1.0)));
  vec2 r = vec2(fbm(st + q + vec2(1.7,9.2)), fbm(st + q + vec2(8.3,2.8)));
  float f = fbm(st + r);

  vec3 color = mix(vec3(1.,.945,.84), vec3(1.,.795,.82), smoothstep(.34,.44,f));
  color = mix(color, vec3(.87,.81,.99), smoothstep(.46,.56,f));
  color = mix(color, vec3(.72,.86,1.), smoothstep(.58,.68,f));
  gl_FragColor = vec4(color,1.);
}`;

export function startGardenSky(canvas: HTMLCanvasElement): void {
  // A low-resolution, slow layer behind the full-resolution UI. CSS covers WebGL failures.
  const gl = canvas.getContext('webgl', { antialias: false, depth: false });
  if (!gl) return;

  const program = gl.createProgram();
  if (!program) return;
  const attach = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) return;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  };
  attach(gl.VERTEX_SHADER, 'attribute vec2 pos; void main(){gl_Position=vec4(pos,0.,1.);}');
  attach(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'pos');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const resolution = gl.getUniformLocation(program, 'resolution');
  const offset = gl.getUniformLocation(program, 'offset');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let distance = 0;
  let previous = 0;
  let frame = 0;

  const draw = (now: number) => {
    if (!previous || now - previous >= 1000 / 24) {
      if (previous) distance += Math.min(now - previous, 100) * 0.000026;
      previous = now;
      gl.uniform1f(offset, distance);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (!reduced.matches) frame = requestAnimationFrame(draw);
  };
  const refresh = () => {
    cancelAnimationFrame(frame);
    previous = 0;
    if (document.hidden || gl.isContextLost()) return;
    const { clientWidth: width, clientHeight: height } = canvas;
    const scale = Math.min(1, 576 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(resolution, canvas.width, canvas.height);
    draw(performance.now());
  };
  canvas.addEventListener('webglcontextlost', () => cancelAnimationFrame(frame));
  window.addEventListener('resize', refresh);
  document.addEventListener('visibilitychange', refresh);
  reduced.addEventListener('change', refresh);
  refresh();
}
