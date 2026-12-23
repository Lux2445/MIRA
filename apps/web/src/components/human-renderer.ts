import type { AvatarClip } from '../../../../packages/shared/src/avatar';
import {
  between,
  compose,
  cross,
  direction,
  dot,
  identity,
  localDirection,
  multiply,
  position,
  qmul,
  sub,
  unit,
  solveArm,
  slerp,
  segmentDistance,
  type Quat,
  type Vec,
} from './human-math';

type Node = {
  name?: string;
  children?: number[];
  matrix?: number[];
  translation?: Vec;
  rotation?: Quat;
  scale?: Vec;
  mesh?: number;
  skin?: number;
};
type Accessor = {
  bufferView: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
  normalized?: boolean;
};
type Material = {
  pbrMetallicRoughness?: { baseColorTexture?: { index: number }; baseColorFactor?: number[] };
  alphaMode?: string;
  alphaCutoff?: number;
};
type Gltf = {
  nodes: Node[];
  scenes: { nodes: number[] }[];
  scene?: number;
  skins: { joints: number[]; inverseBindMatrices: number }[];
  meshes: {
    primitives: {
      attributes: Record<string, number>;
      indices: number;
      material: number;
      mode?: number;
    }[];
  }[];
  accessors: Accessor[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  materials: Material[];
  textures: { extensions: { EXT_texture_webp: { source: number } } }[];
  images: { bufferView: number; mimeType: string }[];
};
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
layout(location=3) in vec4 joints;
layout(location=4) in vec4 weights;
uniform sampler2D bones;
uniform mat4 camera;
out vec3 n; out vec2 tex;
mat4 joint(float i) { int j=int(i); return mat4(texelFetch(bones,ivec2(0,j),0),texelFetch(bones,ivec2(1,j),0),texelFetch(bones,ivec2(2,j),0),texelFetch(bones,ivec2(3,j),0)); }
void main(){ mat4 skin=joint(joints.x)*weights.x+joint(joints.y)*weights.y+joint(joints.z)*weights.z+joint(joints.w)*weights.w;
gl_Position=camera*skin*vec4(pos,1.); n=normalize(mat3(skin)*normal); tex=uv; }`;
const fragment = `#version 300 es
precision highp float;
in vec3 n; in vec2 tex;
uniform sampler2D colorMap; uniform vec4 colorFactor; uniform float cutoff;
out vec4 color;
void main(){ vec4 base=texture(colorMap,tex)*colorFactor; if(base.a<cutoff) discard;
vec3 N=normalize(n); if(!gl_FrontFacing) N=-N;
float key=max(dot(N,normalize(vec3(-.5,.7,1.))),0.);
float fill=max(dot(N,normalize(vec3(.8,.2,.5))),0.);
float rim=pow(1.-abs(N.z),3.)*.10;
vec3 linear=pow(base.rgb,vec3(2.2))*(.52+.60*key+.22*fill)+vec3(rim*.12);
color=vec4(pow(linear,vec3(1./2.2)),base.a); }`;

// This small renderer supports the supplied, embedded GLB and its Mixamo skin.
// It does not download scripts, textures or models from external services.
let model: Promise<ArrayBuffer> | undefined;
export function preloadHuman() {
  return (model ??= fetch('/avatar/mira-v1.glb', { cache: 'force-cache' })
    .then(async (response) => {
      if (!response.ok) throw new Error('Не удалось загрузить 3D-модель.');
      const bytes = await response.arrayBuffer();
      const header = new DataView(bytes);
      if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(8, true) !== bytes.byteLength)
        throw new Error('Не удалось прочитать 3D-модель.');
      return bytes;
    })
    .catch((error) => {
      model = undefined;
      throw error;
    }));
}

export async function createHumanRenderer(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const bytes = await preloadHuman();
  signal.throwIfAborted();
  const header = new DataView(bytes);
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2)
    throw new Error('Неподдерживаемая модель GLB.');
  const jsonLength = header.getUint32(12, true);
  const data: Gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, jsonLength)));
  const bin = 20 + jsonLength + 8;
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  if (!gl) throw new Error('Для 3D-аватара включите аппаратное ускорение браузера (WebGL 2).');
  const buffers: WebGLBuffer[] = [],
    textures: WebGLTexture[] = [],
    arrays: WebGLVertexArrayObject[] = [];
  const shaders: WebGLShader[] = [];
  let program: WebGLProgram | null = null;
  const dispose = () => {
    buffers.forEach((b) => gl.deleteBuffer(b));
    textures.forEach((t) => gl.deleteTexture(t));
    arrays.forEach((a) => gl.deleteVertexArray(a));
    shaders.forEach((s) => gl.deleteShader(s));
    if (program) gl.deleteProgram(program);
  };
  try {
    function shader(type: number, source: string) {
      const s = gl!.createShader(type)!;
      shaders.push(s);
      gl!.shaderSource(s, source);
      gl!.compileShader(s);
      if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS))
        throw new Error(gl!.getShaderInfoLog(s) || 'Ошибка WebGL');
      return s;
    }
    program = gl.createProgram()!;
    gl.attachShader(program, shader(gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program) || 'Ошибка WebGL');
    gl.useProgram(program);
    const uniform = (name: string) => gl.getUniformLocation(program!, name);
    const cameraUniform = uniform('camera'),
      factorUniform = uniform('colorFactor'),
      cutoffUniform = uniform('cutoff');
    gl.uniform1i(uniform('colorMap'), 0);
    gl.uniform1i(uniform('bones'), 1);
    const makeTexture = () => {
      const t = gl.createTexture()!;
      textures.push(t);
      gl.bindTexture(gl.TEXTURE_2D, t);
      return t;
    };
    const maps: WebGLTexture[] = [];
    for (const material of data.materials) {
      const tex = makeTexture();
      maps.push(tex);
      const index = material.pbrMetallicRoughness?.baseColorTexture?.index;
      if (index !== undefined) {
        const image = data.images[data.textures[index].extensions.EXT_texture_webp.source],
          view = data.bufferViews[image.bufferView];
        const bitmap = await createImageBitmap(
          new Blob([new Uint8Array(bytes, bin + (view.byteOffset || 0), view.byteLength)], {
            type: image.mimeType,
          }),
          { premultiplyAlpha: 'none', colorSpaceConversion: 'none' },
        );
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
        bitmap.close();
      } else
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          1,
          1,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          new Uint8Array([255, 255, 255, 255]),
        );
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      signal.throwIfAborted();
    }
    const skin = data.skins[0];
    const jointTexture = makeTexture();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const ib = data.accessors[skin.inverseBindMatrices],
      ibv = data.bufferViews[ib.bufferView];
    const inverse = new Float32Array(
      bytes,
      bin + (ibv.byteOffset || 0) + (ib.byteOffset || 0),
      ib.count * 16,
    );
    const jointData = new Float32Array(skin.joints.length * 16);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA32F,
      4,
      skin.joints.length,
      0,
      gl.RGBA,
      gl.FLOAT,
      jointData,
    );
    const viewBuffers = new Map<number, WebGLBuffer>();
    function bindAccessor(index: number, target: number) {
      const a = data.accessors[index],
        v = data.bufferViews[a.bufferView];
      let buffer = viewBuffers.get(a.bufferView);
      if (!buffer) {
        buffer = gl!.createBuffer()!;
        buffers.push(buffer);
        viewBuffers.set(a.bufferView, buffer);
        gl!.bindBuffer(target, buffer);
        gl!.bufferData(
          target,
          new Uint8Array(bytes, bin + (v.byteOffset || 0), v.byteLength),
          gl!.STATIC_DRAW,
        );
      } else gl!.bindBuffer(target, buffer);
      return { a, v };
    }
    const primitives: {
      vao: WebGLVertexArrayObject;
      count: number;
      type: number;
      offset: number;
      material: number;
    }[] = [];
    for (const node of data.nodes) {
      if (node.mesh === undefined) continue;
      if (node.skin !== 0) throw new Error('Ожидается модель с единым скелетом.');
      for (const p of data.meshes[node.mesh].primitives) {
        const vao = gl.createVertexArray()!;
        arrays.push(vao);
        gl.bindVertexArray(vao);
        for (const [location, name, size] of [
          [0, 'POSITION', 3],
          [1, 'NORMAL', 3],
          [2, 'TEXCOORD_0', 2],
          [3, 'JOINTS_0', 4],
          [4, 'WEIGHTS_0', 4],
        ] as const) {
          const { a, v } = bindAccessor(p.attributes[name], gl.ARRAY_BUFFER);
          gl.enableVertexAttribArray(location);
          gl.vertexAttribPointer(
            location,
            size,
            a.componentType,
            !!a.normalized,
            v.byteStride || 0,
            a.byteOffset || 0,
          );
        }
        const { a } = bindAccessor(p.indices, gl.ELEMENT_ARRAY_BUFFER);
        primitives.push({
          vao,
          count: a.count,
          type: a.componentType,
          offset: a.byteOffset || 0,
          material: p.material,
        });
      }
    }
    const parents = data.nodes.map(() => -1);
    data.nodes.forEach((n, i) => n.children?.forEach((c) => (parents[c] = i)));
    const rotations = data.nodes.map((n) => [...(n.rotation || [0, 0, 0, 1])] as Quat);
    const rest = rotations.map((q) => [...q] as Quat);
    const world = data.nodes.map(() => identity());
    const roots = data.scenes[data.scene || 0].nodes;
    function update(index: number, parent = identity()) {
      const n = data.nodes[index];
      world[index] = multiply(
        parent,
        n.matrix || compose(n.translation, rotations[index], n.scale),
      );
      n.children?.forEach((c) => update(c, world[index]));
    }
    const updateAll = () => roots.forEach((r) => update(r));
    updateAll();
    const names = new Map<string, number>();
    data.nodes.forEach((n, i) =>
      names.set((n.name || '').replace(/^mixamorig:/, '').replace(/_\d+$/, ''), i),
    );
    function bone(name: string) {
      const i = names.get(name);
      if (i === undefined) throw new Error(`Нет кости ${name}`);
      return i;
    }
    for (const side of ['Left', 'Right'])
      for (const name of ['Arm', 'ForeArm', 'Hand', 'HandIndex1', 'HandPinky1']) bone(side + name);
    function aim(index: number, child: number, target: Vec) {
      if (Math.hypot(...target) < 1e-5) return;
      const parent = parents[index] < 0 ? identity() : world[parents[index]];
      const current = localDirection(parent, sub(position(world[child]), position(world[index])));
      const desired = localDirection(parent, target);
      rotations[index] = qmul(between(current, desired), rotations[index]);
      update(index, parent);
    }
    const left = position(world[bone('LeftArm')]),
      right = position(world[bone('RightArm')]);
    const head = position(world[bone('HeadTop_End')]);
    const width = Math.hypot(...sub(left, right));
    const shoulderCenter: Vec = left.map((v, i) => (v + right[i]) / 2) as Vec;
    const armLengths = ['Left', 'Right'].map((side) => [
      Math.hypot(
        ...sub(position(world[bone(side + 'ForeArm')]), position(world[bone(side + 'Arm')])),
      ),
      Math.hypot(
        ...sub(position(world[bone(side + 'Hand')]), position(world[bone(side + 'ForeArm')])),
      ),
    ]);
    const center: Vec = [(left[0] + right[0]) / 2, left[1] - 0.3 * width, 0];
    const height = Math.max(width * 3.8, (head[1] - center[1]) * 2.3);
    let lastPose: NonNullable<AvatarClip['frames'][number]> | null = null;
    function sample(clip: AvatarClip | null, seconds: number) {
      if (!clip?.frames.length) return null;
      const f = Math.min(seconds * clip.fps, clip.frames.length - 1);
      let l = Math.floor(f),
        u = Math.ceil(f);
      while (l > 0 && !clip.frames[l]) l--;
      while (u < clip.frames.length - 1 && !clip.frames[u]) u++;
      const a = clip.frames[l] || clip.frames[u],
        b = clip.frames[u] || a;
      if (!a || !b) return null;
      const t = l === u ? 0 : (f - l) / (u - l);
      return a.map((points, k) =>
        points && b[k]
          ? points.map((p, i) => p.map((v, c) => v + (b[k]![i][c] - v) * t) as Vec)
          : points || b[k],
      ) as NonNullable<AvatarClip['frames'][number]>;
    }
    let previousSeconds = -1;
    let previousClip: AvatarClip | null = null;
    let displayed = rest.map((q) => [...q] as Quat);
    let transitionFrom = displayed;
    let transitionStart = 0;
    let hasDisplayedPose = false;
    const sides = [
      ['Left', 0],
      ['Right', 1],
    ] as const;
    const subtree = (root: number): number[] => [
      root,
      ...(data.nodes[root].children || []).flatMap(subtree),
    ];
    const armNodes = sides.map(([side]) => subtree(bone(side + 'Arm')));
    function handCapsules(side: string) {
      const p = (name: string) => position(world[bone(side + name)]);
      const result: { a: Vec; b: Vec; radius: number }[] = [];
      for (const finger of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
        for (let i = 1; i <= 3; i++)
          result.push({
            a: p('Hand' + finger + i),
            b: p('Hand' + finger + (i + 1)),
            radius: width * 0.026,
          });
      }
      for (const finger of ['Index', 'Middle', 'Ring', 'Pinky'])
        result.push({ a: p('Hand'), b: p('Hand' + finger + '1'), radius: width * 0.06 });
      result.push({ a: p('HandIndex1'), b: p('HandPinky1'), radius: width * 0.06 });
      return result;
    }
    function handClearance() {
      const a = handCapsules('Left'),
        b = handCapsules('Right');
      return Math.min(
        ...a.flatMap((x) =>
          b.map((y) => segmentDistance(x.a, x.b, y.a, y.b) - x.radius - y.radius),
        ),
      );
    }
    const render = (clip: AvatarClip | null, seconds: number, angle: number) => {
      // Keep the previous pose while the next clip loads. Never expose bind/T-pose.
      if (!clip?.frames.length) return;
      if (clip !== previousClip || seconds < previousSeconds) {
        lastPose = null;
        transitionFrom = displayed.map((q) => [...q] as Quat);
        transitionStart = hasDisplayedPose ? performance.now() : -Infinity;
      }
      previousClip = clip;
      previousSeconds = seconds;
      const frame = sample(clip, seconds);
      if (frame) lastPose = frame;
      rotations.forEach((_, i) => (rotations[i] = [...rest[i]]));
      updateAll();
      function retarget(side: 'Left' | 'Right', k: 0 | 1, depthOffset = 0) {
        const arm = bone(side + 'Arm'),
          forearm = bone(side + 'ForeArm'),
          hand = bone(side + 'Hand');
        const pose = lastPose?.[0],
          fingers = lastPose?.[k + 1];
        armNodes[k].forEach((i) => {
          rotations[i] = [...rest[i]];
        });
        update(arm, world[parents[arm]]);
        if (pose && fingers) {
          // Pose z from monocular video is not metric: raw values put the wrists
          // beyond the arm reach. Compress body depth, preserving local hand shape.
          const toRig = (p: Vec): Vec =>
            p.map((v, i) => shoulderCenter[i] + v * width * (i === 2 ? 0.28 : 1)) as Vec;
          const shoulder = position(world[arm]);
          const target = toRig(fingers?.[0] ?? pose[7 + k]);
          target[2] += depthOffset;
          const solved = solveArm(
            shoulder,
            target,
            toRig(pose[5 + k]),
            armLengths[k][0],
            armLengths[k][1],
          );
          aim(arm, forearm, sub(solved.elbow, shoulder));
          aim(forearm, hand, sub(solved.wrist, position(world[forearm])));
        } else {
          // No hand was observed in this clip (the passive arm in "yes").
          // Do not animate it using guessed pose depth or ambiguous elbow bends.
          const shoulder = position(world[arm]);
          const sign = k === 0 ? 1 : -1;
          const target: Vec = [
            shoulderCenter[0] + sign * 0.66 * width,
            shoulderCenter[1] - 1.35 * width,
            shoulderCenter[2] + 0.32 * width,
          ];
          const hint: Vec = [
            shoulderCenter[0] + sign * 0.74 * width,
            shoulderCenter[1] - 0.65 * width,
            shoulderCenter[2] + 0.12 * width,
          ];
          const solved = solveArm(shoulder, target, hint, armLengths[k][0], armLengths[k][1]);
          aim(arm, forearm, sub(solved.elbow, shoulder));
          aim(forearm, hand, sub(solved.wrist, position(world[forearm])));
        }
        if (fingers) {
          const middle = bone(side + 'HandMiddle1');
          aim(hand, middle, sub(fingers[9], fingers[0]));
          // Match the palm's roll as well as the direction of the middle finger.
          const axis = unit(sub(position(world[middle]), position(world[hand])));
          const current = sub(
            position(world[bone(side + 'HandIndex1')]),
            position(world[bone(side + 'HandPinky1')]),
          );
          const desired = sub(fingers[5], fingers[17]);
          const projected = (v: Vec) => unit(sub(v, axis.map((x) => x * dot(v, axis)) as Vec));
          const a = projected(current),
            b = projected(desired);
          const theta = Math.atan2(dot(axis, cross(a, b)), Math.max(-1, Math.min(1, dot(a, b))));
          const localAxis = unit(localDirection(world[parents[hand]], axis));
          rotations[hand] = qmul(
            [...localAxis.map((v) => v * Math.sin(theta / 2)), Math.cos(theta / 2)] as Quat,
            rotations[hand],
          );
          update(hand, world[parents[hand]]);
          for (const [name, start] of [
            ['Thumb', 1],
            ['Index', 5],
            ['Middle', 9],
            ['Ring', 13],
            ['Pinky', 17],
          ] as const)
            for (let j = 1; j <= 3; j++)
              aim(
                bone(side + 'Hand' + name + j),
                bone(side + 'Hand' + name + (j + 1)),
                sub(fingers[start + j], fingers[start + j - 1]),
              );
        } else {
          aim(hand, bone(side + 'HandMiddle1'), [0, -1, 0.1]);
        }
      }
      sides.forEach(([side, k]) => retarget(side, k));
      let contactCorrection = 0;
      if (clip.gesture === 'world') {
        // Resolve contact using the avatar's actual palm/finger bones, not video
        // wrist distance: mesh hands have different proportions from the signer.
        for (let iteration = 0; iteration < 24 && handClearance() < width * 0.008; iteration++) {
          contactCorrection += width * 0.0125;
          // Separate toward the viewer only; moving the rear hand backwards
          // would bury the wrist/forearm in the torso.
          retarget('Left', 0, contactCorrection * 2);
          retarget('Right', 1, 0);
        }
      }
      // Blend between clips instead of snapping through bind pose during fetch.
      const transition = Math.min(1, (performance.now() - transitionStart) / 220);
      const blend = clip.gesture === 'world' ? 1 : transition * transition * (3 - 2 * transition);
      rotations.forEach((q, i) => {
        rotations[i] = slerp(transitionFrom[i], q, blend);
      });
      displayed = rotations.map((q) => [...q] as Quat);
      hasDisplayedPose = true;
      updateAll();
      skin.joints.forEach((n, i) =>
        jointData.set(multiply(world[n], inverse.subarray(i * 16, i * 16 + 16)), i * 16),
      );
      const ratio = Math.min(window.devicePixelRatio || 1, 2),
        w = Math.max(1, Math.round(canvas.clientWidth * ratio)),
        h = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const rotation = compose([0, 0, 0], [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)]);
      const view = multiply(rotation, compose(center.map((v) => -v) as Vec));
      const projection = identity();
      projection[0] = 2 / ((height * w) / h);
      projection[5] = 2 / height;
      projection[10] = -1 / (width * 8);
      gl.useProgram(program);
      gl.uniformMatrix4fv(cameraUniform, false, multiply(projection, view));
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, jointTexture);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4, skin.joints.length, gl.RGBA, gl.FLOAT, jointData);
      gl.activeTexture(gl.TEXTURE0);
      for (const p of primitives) {
        const material = data.materials[p.material];
        gl.bindVertexArray(p.vao);
        gl.bindTexture(gl.TEXTURE_2D, maps[p.material]);
        gl.uniform4fv(
          factorUniform,
          material.pbrMetallicRoughness?.baseColorFactor || [1, 1, 1, 1],
        );
        gl.uniform1f(
          cutoffUniform,
          material.alphaMode === 'MASK' ? (material.alphaCutoff ?? 0.5) : 0.12,
        );
        gl.drawElements(gl.TRIANGLES, p.count, p.type, p.offset);
      }
      return {
        handClearance: handClearance() / width,
        contactCorrection: contactCorrection / width,
        wrists: sides.map(([side]) => position(world[bone(side + 'Hand')])),
      };
    };
    return { render, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
