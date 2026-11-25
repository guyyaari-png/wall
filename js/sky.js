// Realistic Sky: procedural cumulus (domain-warped noise) lit from the sun, two depth layers.
// Scrolling glides the clouds up and sideways with easing; a very slow wind keeps them alive.
(function realisticSky() {
  const canvas = document.getElementById('skyCanvas');
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return;

  const vertex = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }';
  const fragment = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform vec2 uRes;
    uniform float uTime;
    uniform float uScroll;

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      mat2 r = mat2(1.6, 1.2, -1.2, 1.6);
      for (int i = 0; i < 6; i++) {
        v += a * noise(p);
        p = r * p;
        a *= 0.5;
      }
      return v;
    }

    // Raw cloud thickness; the visible edge is a threshold on it
    float cloudField(vec2 p) {
      vec2 q = vec2(fbm(p), fbm(p + vec2(5.2, 1.3)));
      return fbm(p + 0.5 * q);
    }

    void main() {
      vec2 uv = gl_FragCoord.xy / uRes;
      float aspect = uRes.x / uRes.y;

      // Sky: deep blue overhead, pale haze toward the bottom, warm glow from the sun top right
      vec3 zenith = vec3(0.13, 0.40, 0.82);
      vec3 horizon = vec3(0.70, 0.85, 0.97);
      vec3 col = mix(horizon, zenith, pow(uv.y, 0.75));
      float sun = length((uv - vec2(0.88, 1.08)) * vec2(aspect, 1.0));
      col += vec3(1.0, 0.96, 0.88) * (0.30 * exp(-sun * 2.6) + 0.18 * exp(-sun * 10.0));

      vec2 toSun = normalize(vec2(0.55, 0.85)) * 0.055;

      for (int L = 0; L < 2; L++) {
        float fl = float(L);
        float scale = mix(3.2, 1.9, fl);       // far layer has smaller clouds
        float depth = mix(0.45, 1.0, fl);       // and moves slower
        vec2 p = vec2(uv.x * aspect, uv.y) * scale + vec2(fl * 17.0, fl * 9.0);
        p += vec2(uTime * 0.0045 * depth + uScroll * 0.00022 * depth, -uScroll * 0.00075 * depth);

        float cover = mix(0.53, 0.505, fl);
        float raw = cloudField(p);
        float d = smoothstep(cover, cover + 0.15, raw);
        if (d < 0.002) continue;

        // Light: where the cloud thins toward the sun it is lit, where it thickens it is in shadow
        float rawSun = cloudField(p + toSun);
        float lit = clamp(0.78 + (raw - rawSun) * 6.0 - (raw - cover) * 0.9, 0.0, 1.0);

        vec3 shadowCol = mix(vec3(0.66, 0.73, 0.84), vec3(0.74, 0.80, 0.89), fl);
        vec3 brightCol = vec3(1.0, 0.995, 0.985);
        vec3 cloud = mix(shadowCol, brightCol, lit);
        cloud += vec3(0.10, 0.09, 0.07) * (1.0 - d) * lit;   // silver lining on thin edges
        cloud = mix(cloud, horizon, 0.18 * (1.0 - fl) * (1.0 - uv.y)); // far clouds sit in the haze

        col = mix(col, cloud, d * mix(0.82, 0.97, fl));
      }

      gl_FragColor = vec4(col, 1.0);
    }`;

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
  }

  const vs = compile(gl.VERTEX_SHADER, vertex);
  const fs = compile(gl.FRAGMENT_SHADER, fragment);
  if (!vs || !fs) return;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uTime = gl.getUniformLocation(prog, 'uTime');
  const uScroll = gl.getUniformLocation(prog, 'uScroll');

  // Render below screen resolution: clouds are soft by nature, and it keeps scrolling smooth
  function resize() {
    const scale = Math.min(window.devicePixelRatio || 1, 2) * 0.6;
    canvas.width = Math.round(window.innerWidth * scale);
    canvas.height = Math.round(window.innerHeight * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uRes, canvas.width, canvas.height);
  }

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shownScroll = window.scrollY;
  const start = performance.now();

  function draw() {
    gl.uniform1f(uTime, reduceMotion ? 0 : (performance.now() - start) / 1000);
    gl.uniform1f(uScroll, reduceMotion ? 0 : shownScroll);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function frame() {
    shownScroll += (window.scrollY - shownScroll) * 0.08;
    draw();
    requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener('resize', () => { resize(); draw(); });
  if (reduceMotion) draw();
  else requestAnimationFrame(frame);
})();
