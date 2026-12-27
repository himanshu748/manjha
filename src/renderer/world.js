// Geometry for the rooftop festival. The city is batched into a single mesh.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const vec = (x, y, z = 0) => new T.Vector3(x, y, z);
const solid = (color) => new T.MeshBasicMaterial({ color, side: T.DoubleSide });
export function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geometry, material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
export function cable(parent, points, color, r = 0.008) {
  return mesh(parent, new T.TubeGeometry(new T.CatmullRomCurve3(points), 28, r, 5, false), solid(color));
}

export function skyline(world) {
  const pieces = [];
  let seed = 432;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function paint(g, color, x, y, z) {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.deleteAttribute('uv');
    const c = new T.Color(color),
      rgb = [];
    for (let i = 0; i < geo.attributes.position.count; i++) rgb.push(c.r, c.g, c.b);
    geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    pieces.push(geo.translate(x, y, z));
  }
  const box = (x, y, z, w, h, d, c) => paint(new T.BoxGeometry(w, h, d), c, x, y, z);
  function tower(x, y, z, s, c) {
    const drum = (r, t, h, H) => paint(new T.CylinderGeometry(t * s, r * s, h * s, 12), c, x, y + s * H, z);
    drum(0.39, 0.39, 0.86, 0.43);
    drum(0.51, 0.47, 0.09, 0.88);
    drum(0.37, 0.34, 0.09, 1);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      paint(
        new T.CylinderGeometry(0.033 * s, 0.042 * s, 0.44 * s, 6),
        c,
        x + 0.32 * s * Math.sin(a),
        y + 1.22 * s,
        z + 0.32 * s * Math.cos(a),
      );
    }
    drum(0.48, 0.45, 0.09, 1.46);
    const profile = [
      [0.37, 1.5],
      [0.4, 1.63],
      [0.34, 1.78],
      [0.1, 1.98],
      [0.04, 2.06],
      [0, 2.09],
    ];
    paint(
      new T.LatheGeometry(
        profile.map(([r, h]) => new T.Vector2(s * r, s * h)),
        16,
      ),
      c,
      x,
      y,
      z,
    );
    drum(0.032, 0.007, 0.36, 2.12);
    drum(0.073, 0.048, 0.08, 2.1);
    for (let i = -1; i <= 1; i += 2)
      box(x + i * 0.135 * s, y + 0.54 * s, z + 0.39 * s, 0.065 * s, 0.23 * s, 0.032 * s, '#ffc078');
  }
  const layers = [
    [-23, -4.8, 3.5, '#be6072'],
    [-13, -4.5, 2.7, '#90435f'],
    [-6, -3.94, 2, '#583256'],
    [-1, -3.77, 1.45, '#352346'],
    [3, -3.21, 1, '#201932'],
  ];
  for (const [z, top, s, c] of layers) {
    let x = -18 * s;
    while (x < 18 * s) {
      const w = (0.49 + random() * 1.35) * s,
        y = top - random() * 0.94 * s,
        depth = s * 0.6,
        mid = x + w / 2;
      const tone = new T.Color(c).multiplyScalar(0.65 + random() * 0.53);
      box(mid, y - 4, z, w, 8, depth, tone);
      box(mid, y, z, w + 0.09 * s, 0.065 * s, depth + 0.15 * s, c);
      if (random() < 0.42) box(mid, y + 0.14 * s, z, w * 0.49, 0.29 * s, depth * 0.8, tone);
      if (random() < 0.27) tower(mid, y, z, 0.48 * s, c);
      else if (random() < 0.42) {
        box(mid, y + 0.24 * s, z, 0.023 * s, 0.54 * s, 0.023 * s, c);
        box(mid, y + 0.46 * s, z, 0.25 * s, 0.016 * s, 0.02 * s, c);
      }
      for (let k = 0; k < Math.floor((w / s) * 3.5); k++) {
        const X = x + s * (0.14 + k * 0.28);
        if (random() < 0.68)
          box(
            X,
            y - s * (0.25 + Math.floor(random() * 2) * 0.34),
            z + depth * 0.51,
            0.105 * s,
            0.165 * s,
            0.02 * s,
            random() < 0.5 ? '#ffb661' : '#ec7651',
          );
        if (z >= -6) box(X, y + 0.08 * s, z + depth * 0.47, 0.095 * s, 0.18 * s, 0.09 * s, c);
      }
      x += w - 0.02;
    }
  }
  // Chhatris on the near haveli and a second row of smaller cupolas.
  for (const [x, s] of [
    [4.05, 1.04],
    [5.28, 0.68],
    [2.82, 0.68],
    [-4.9, 0.9],
  ])
    tower(x, -3.42, 2.8, s, '#231932');
  const city = mesh(world, mergeGeometries(pieces), new T.MeshLambertMaterial({ vertexColors: true }));
  city.rotation.y = -0.023;
  // Balcony lights and pennants suspended between rooftops.
  for (let k = 0; k < 3; k++) {
    const from = vec(-9 + k * 6, -2.42, 4),
      to = vec(-3 + k * 6, -2.42, 4);
    const at = (t) =>
      from
        .clone()
        .lerp(to, t)
        .add(vec(0, -2.45 * t * (1 - t), 0));
    cable(world, [from, at(0.25), at(0.5), at(0.75), to], '#261836', 0.012);
    for (let i = 1; i < 22; i++) {
      const p = at(i / 22);
      if (i % 2 === 0)
        mesh(
          world,
          new T.ConeGeometry(0.091, 0.255, 3),
          solid(['#f94161', '#ffae36', '#33babb'][i % 3]),
          p.x,
          p.y - 0.11,
          p.z,
        ).rotation.z = 3.38;
      else mesh(world, new T.SphereGeometry(0.029, 6, 4), solid('#ffe19c'), p.x, p.y - 0.045, p.z);
    }
  }
}

export function sky(world) {
  const uniforms = { aspect: { value: 1 }, storm: { value: 0 }, time: { value: 0 } };
  const mat = new T.ShaderMaterial({
    uniforms,
    depthWrite: false,
    depthTest: false,
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader: `
      varying vec2 v;
      uniform float aspect,storm,time;
      float hash(vec2 p){return fract(sin(dot(p,vec2(41.31,289.21)))*43758.54);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec2 p=vec2((v.x-.76)*aspect,v.y-.365);
        float d=length(p);
        vec3 c=mix(vec3(1.,.51,.35),vec3(.85,.31,.49),smoothstep(.25,.64,v.y));
        c=mix(c,vec3(.155,.127,.34),smoothstep(.5,1.08,v.y));
        c+=vec3(.32,.34,.12)*exp(-d*3.7);
        vec2 q=vec2(p.x*4.+time*.018,v.y*26.);
        float n=noise(q)*.56+noise(q*2.3)*.26+noise(q*5.7)*.13+noise(q*12.)*.05;
        float cloud=smoothstep(.56,.75,n)*smoothstep(.1,.3,v.y);
        c=mix(c,vec3(1.,.71,.61),cloud*.43);
        c+=vec3(.15,.16,.095)*exp(-abs(d-.11)*14.);
        c=mix(c,vec3(1.,.968,.76),1.-smoothstep(.104,.106,d));
        c=mix(c,vec3(.11,.13,.26)+vec3(.19,.17,.24)*n,storm*.85);
        c+=.023*(hash(gl_FragCoord.xy)-.5);
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const m = mesh(world, new T.PlaneGeometry(2, 2), mat);
  m.frustumCulled = false;
  m.renderOrder = -100;
  return uniforms;
}

// A bent paper sail, with a raised spine, bowed cross spar, contrasting border and fabric tail.
export function kite(world, colors, detail = true) {
  const group = new T.Group();
  world.add(group);
  const corners = [vec(0, 1), vec(0.94, 0.12, -0.18), vec(0, -1.1), vec(-0.94, 0.12, -0.18)];
  const hub = vec(0, 0.12, 0.21);
  const materials = colors.map((color) => new T.MeshLambertMaterial({ color, side: T.DoubleSide }));
  function panel(a, b, c, mat) {
    const g = new T.BufferGeometry().setFromPoints([a, b, c]);
    g.computeVertexNormals();
    mesh(group, g, mat);
  }
  const cream = solid('#fff0bc'),
    edge = solid('#63203a');
  for (let i = 0; i < 4; i++) {
    const a = corners[i],
      b = corners[(i + 1) % 4];
    const along = (p, t) => hub.clone().lerp(p, t);
    panel(hub, a, b, materials[i]);
    if (!detail) continue;
    for (const [r, R, m] of [
      [0.68, 0.75, cream],
      [0.78, 0.81, cream],
      [0.96, 1, edge],
    ]) {
      const lift = vec(0, 0, 0.009);
      const [u, v, w, x] = [along(a, r), along(a, R), along(b, R), along(b, r)].map((p) => p.add(lift));
      panel(u, v, w, m);
      panel(u, w, x, m);
    }
  }
  if (detail) {
    cable(group, [corners[0], vec(0, 0.12, 0.24), corners[2]], '#623341', 0.012);
    cable(
      group,
      [corners[3], vec(-0.48, 0.25, 0.063), vec(0, 0.28, 0.23), vec(0.48, 0.25, 0.063), corners[1]],
      '#6c2939',
      0.012,
    );
    mesh(group, new T.CircleGeometry(0.215, 36), edge, 0, 0.12, 0.25);
    mesh(group, new T.CircleGeometry(0.18, 36), cream, 0, 0.12, 0.26);
    mesh(group, new T.CircleGeometry(0.122, 4), solid('#d22c45'), 0, 0.12, 0.27);
    mesh(group, new T.CircleGeometry(0.053, 4), cream, 0, 0.12, 0.275);
  }
  const tail = new T.Group();
  group.add(tail);
  tail.position.y = -1.08;
  for (let i = 0; i < (detail ? 6 : 2); i++) {
    const bob = new T.Group();
    tail.add(bob);
    mesh(bob, new T.CylinderGeometry(0.009, 0.009, 0.28, 5), cream, 0, -0.14);
    for (const side of [-1, 1]) {
      const wing = mesh(bob, new T.ConeGeometry(0.092, 0.17, 3), materials[(i + 1) % 4], side * 0.083, -0.25);
      wing.rotation.z = (side * Math.PI) / 2;
    }
  }
  group.userData.wave = (t) => {
    let x = 0,
      y = 0,
      z = 0;
    tail.children.forEach((b, i) => {
      const a = -0.45 + 0.48 * Math.sin(t * 3 - i * 0.78);
      b.position.set(x, y, z);
      b.rotation.z = a;
      x += 0.27 * Math.sin(a);
      y -= 0.27 * Math.cos(a);
      z += 0.045 * Math.sin(t + i);
    });
  };
  return group;
}
