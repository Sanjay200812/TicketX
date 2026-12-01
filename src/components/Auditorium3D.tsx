'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { CameraControls, Html } from '@react-three/drei';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Seat, SeatLayout } from '@/lib/types';
import { inr } from '@/lib/format';

/* ------------------------------------------------------------------ */
/*  Seat plan → 3D positions                                           */
/*  Rows sit on arcs around a point behind the screen, so every seat  */
/*  faces the centre of the screen, as in a real auditorium.          */
/* ------------------------------------------------------------------ */

type Placed = { seat: Seat; x: number; y: number; z: number; rot: number; wide: boolean; tierLabel: string; price: number };
type Step = { r0: number; r1: number; y: number; rail: boolean; span: number };
type RowEnd = { row: string; left: THREE.Vector3; right: THREE.Vector3 };

const SEAT_W = 0.56;
const RECLINER_W = 0.9;
const AISLE = 0.95;
const ROW_D = 1.0;
const RECLINER_D = 1.7;
const RISE = 0.24;
const CLASS_GAP = 0.6;
const SIDE_AISLE = 1.3;
const SCREEN_Z = -4.6;

function place(layout: SeatLayout) {
  const tierById = Object.fromEntries(layout.tiers.map((t) => [t.id, t]));
  const frontFirst = [...layout.rows].reverse(); // the plan lists the back row first
  // Flat plan first: x across, z away from the screen
  type FlatRow = { row: string; z: number; y: number; depth: number; newClass: boolean; seats: { seat: Seat; x: number }[]; wide: boolean; tier: string; price: number };
  const flat: FlatRow[] = [];
  let z = 0;
  let y = 0;
  let maxW = 0;
  frontFirst.forEach((row, ri) => {
    const tier = tierById[row.tierId];
    const wide = !!tier?.recliner;
    const depth = wide ? RECLINER_D : ROW_D;
    const newClass = ri > 0 && frontFirst[ri - 1].tierId !== row.tierId;
    if (ri > 0) {
      z += (depth + flat[flat.length - 1].depth) / 2 + (newClass ? CLASS_GAP : 0);
      y += RISE * (wide ? 1.5 : 1) + (newClass ? RISE * 0.6 : 0);
    }
    const unit = wide ? RECLINER_W : SEAT_W;
    const width = row.cells.reduce((w, c) => w + (c ? unit : AISLE), 0);
    maxW = Math.max(maxW, width);
    let x = -width / 2;
    const seats: FlatRow['seats'] = [];
    row.cells.forEach((c) => {
      if (!c) {
        x += AISLE;
        return;
      }
      seats.push({ seat: c, x: x + unit / 2 });
      x += unit;
    });
    flat.push({ row: row.row, z, y, depth, newClass, seats, wide, tier: tier?.label ?? '', price: tier?.price ?? 0 });
  });

  // Bend each row onto an arc centred behind the screen; wider halls get a gentler curve
  const focusZ = SCREEN_Z - Math.max(18, maxW * 1.25);
  const placed: Placed[] = [];
  const steps: Step[] = [];
  const ends: RowEnd[] = [];
  const roomW = maxW + SIDE_AISLE * 2;
  flat.forEach((r, i) => {
    const R = r.z - focusZ;
    r.seats.forEach(({ seat, x }) => {
      const th = x / R;
      placed.push({ seat, x: R * Math.sin(th), y: r.y, z: focusZ + R * Math.cos(th), rot: th, wide: r.wide, tierLabel: r.tier, price: r.price });
    });
    const first = placed[placed.length - r.seats.length];
    const last = placed[placed.length - 1];
    if (first && last) ends.push({ row: r.row, left: new THREE.Vector3(first.x, r.y, first.z), right: new THREE.Vector3(last.x, r.y, last.z) });
    const r0 = R - r.depth / 2 - (r.newClass ? CLASS_GAP : 0);
    const next = flat[i + 1];
    const r1 = next ? next.z - focusZ - next.depth / 2 - (next.newClass ? CLASS_GAP : 0) : R + r.depth / 2 + 2.5;
    steps.push({ r0, r1, y: r.y, rail: r.newClass, span: Math.asin(Math.min(0.98, roomW / 2 / Math.max(r0, roomW / 2 + 0.01))) });
  });
  return { placed, steps, ends, focusZ, depth: z, height: y, width: roomW };
}

/* ------------------------------------------------------------------ */
/*  Procedural textures                                                */
/* ------------------------------------------------------------------ */

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  t.anisotropy = 4;
  return t;
}

/** Deep red cinema carpet with a small diamond pattern */
const carpet = (repeat: [number, number]) =>
  canvasTexture(
    128,
    128,
    (ctx) => {
      ctx.fillStyle = '#2a1418';
      ctx.fillRect(0, 0, 128, 128);
      ctx.strokeStyle = 'rgba(255,170,90,0.10)';
      ctx.lineWidth = 2;
      for (let i = -128; i < 256; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 128, 128);
        ctx.moveTo(i + 128, 0);
        ctx.lineTo(i, 128);
        ctx.stroke();
      }
      for (let k = 0; k < 600; k++) {
        ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`;
        ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
      }
    },
    repeat,
  );

/** Velvet curtain folds */
const curtain = () =>
  canvasTexture(256, 8, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 256, 0);
    for (let i = 0; i <= 8; i++) {
      g.addColorStop(i / 8, i % 2 ? '#3d0a10' : '#7a1622');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 8);
  });

/** Fabric wall panels */
const fabric = (repeat: [number, number]) =>
  canvasTexture(
    64,
    64,
    (ctx) => {
      ctx.fillStyle = '#231922';
      ctx.fillRect(0, 0, 64, 64);
      for (let y = 0; y < 64; y += 2) {
        ctx.fillStyle = `rgba(255,255,255,${0.015 + Math.random() * 0.02})`;
        ctx.fillRect(0, y, 64, 1);
      }
    },
    repeat,
  );

const letterCache = new Map<string, THREE.Texture>();
function letterTexture(s: string) {
  let t = letterCache.get(s);
  if (!t) {
    t = canvasTexture(64, 64, (ctx) => {
      ctx.fillStyle = 'rgba(255,190,110,0.95)';
      ctx.font = '700 40px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s, 32, 34);
    });
    letterCache.set(s, t);
  }
  return t;
}

/* ------------------------------------------------------------------ */
/*  Colours                                                           */
/* ------------------------------------------------------------------ */

const SOLD = new THREE.Color('#34343a');
const SELECTED = new THREE.Color('#57b56f');
const HOVER_LIFT = 0.35;

/* ------------------------------------------------------------------ */
/*  Seats (instanced)                                                  */
/* ------------------------------------------------------------------ */

function Seats({
  placed,
  colors,
  selected,
  onPick,
  onHover,
}: {
  placed: Placed[];
  colors: Record<string, string>;
  selected: Set<string>;
  onPick: (s: Seat) => void;
  onHover: (p: Placed | null) => void;
}) {
  const cushions = useRef<THREE.InstancedMesh>(null);
  const backs = useRef<THREE.InstancedMesh>(null);
  const arms = useRef<THREE.InstancedMesh>(null);
  const rests = useRef<THREE.InstancedMesh>(null);
  const halos = useRef<THREE.InstancedMesh>(null);
  const [hover, setHover] = useState<number | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  const wideCount = useMemo(() => placed.filter((p) => p.wide).length, [placed]);

  const geo = useMemo(
    () => ({
      cushion: new RoundedBoxGeometry(1, 0.17, 0.52, 2, 0.06),
      back: new RoundedBoxGeometry(1, 0.66, 0.13, 2, 0.06),
      arm: new RoundedBoxGeometry(0.07, 0.34, 0.5, 1, 0.03),
      rest: new RoundedBoxGeometry(1, 0.1, 0.42, 2, 0.04),
      halo: new THREE.CircleGeometry(0.42, 32),
    }),
    [],
  );
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);

  // Matrices: placed once per plan. Each seat is turned to face the screen.
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    o.rotation.order = 'YXZ';
    const local = new THREE.Vector3();
    const put = (mesh: THREE.InstancedMesh, i: number, pl: Placed, off: [number, number, number], scale: [number, number, number], tilt = 0) => {
      local.set(...off).applyAxisAngle(new THREE.Vector3(0, 1, 0), pl.rot);
      o.position.set(pl.x + local.x, pl.y + local.y, pl.z + local.z);
      o.rotation.set(tilt, pl.rot, 0);
      o.scale.set(...scale);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    };
    let r = 0;
    placed.forEach((pl, i) => {
      const unit = pl.wide ? RECLINER_W : SEAT_W;
      const w = unit * 0.84;
      put(cushions.current!, i, pl, [0, pl.wide ? 0.36 : 0.4, 0], [w, pl.wide ? 1.3 : 1, pl.wide ? 1.35 : 1]);
      put(backs.current!, i, pl, [0, pl.wide ? 0.72 : 0.76, pl.wide ? 0.38 : 0.27], [w, pl.wide ? 1.05 : 1, 1], 0.14);
      // an armrest on the left of each seat, and one closing the right end of each block
      put(arms.current!, i * 2, pl, [-unit / 2, 0.5, 0.04], [pl.wide ? 1.6 : 1, 1, pl.wide ? 1.3 : 1]);
      const next = placed[i + 1];
      const endOfBlock = !next || next.y !== pl.y || Math.hypot(next.x - pl.x, next.z - pl.z) > unit * 1.2;
      put(arms.current!, i * 2 + 1, pl, [unit / 2, 0.5, 0.04], endOfBlock ? [pl.wide ? 1.6 : 1, 1, 1] : [0.0001, 0.0001, 0.0001]);
      if (pl.wide && rests.current) put(rests.current, r++, pl, [0, 0.26, -0.52], [w * 0.9, 1, 1]);
    });
    [cushions, backs, arms, rests].forEach((ref) => {
      if (!ref.current) return;
      ref.current.instanceMatrix.needsUpdate = true;
      ref.current.computeBoundingSphere();
    });
    invalidate();
  }, [placed, invalidate]);

  // Colours and the glow under picked seats: on selection / hover change
  useLayoutEffect(() => {
    const c = new THREE.Color();
    const white = new THREE.Color('#ffffff');
    const o = new THREE.Object3D();
    let r = 0;
    let h = 0;
    placed.forEach((pl, i) => {
      const sold = pl.seat.status !== 'available';
      const picked = selected.has(pl.seat.id);
      if (picked) c.copy(SELECTED);
      else if (sold) c.copy(SOLD);
      else {
        c.set(colors[pl.seat.tierId] ?? '#22324a');
        if (hover === i) c.lerp(white, HOVER_LIFT);
      }
      cushions.current!.setColorAt(i, c);
      backs.current!.setColorAt(i, c);
      if (pl.wide && rests.current) rests.current.setColorAt(r++, c);
      if (picked && halos.current && h < 20) {
        o.position.set(pl.x, pl.y + 0.02, pl.z);
        o.rotation.set(-Math.PI / 2, 0, 0);
        o.scale.setScalar(pl.wide ? 1.4 : 1);
        o.updateMatrix();
        halos.current.setMatrixAt(h++, o.matrix);
      }
    });
    cushions.current!.instanceColor!.needsUpdate = true;
    backs.current!.instanceColor!.needsUpdate = true;
    if (rests.current?.instanceColor) rests.current.instanceColor.needsUpdate = true;
    if (halos.current) {
      halos.current.count = h;
      halos.current.instanceMatrix.needsUpdate = true;
    }
    invalidate();
  }, [placed, colors, selected, hover, invalidate]);

  const move = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const i = e.instanceId ?? null;
    if (i === hover) return;
    const ok = i !== null && placed[i].seat.status === 'available';
    setHover(ok ? i : null);
    onHover(ok ? placed[i!] : null);
    document.body.style.cursor = ok ? 'pointer' : 'default';
  };
  const out = () => {
    setHover(null);
    onHover(null);
    document.body.style.cursor = 'default';
  };
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6) return; // was a drag, not a tap
    const i = e.instanceId;
    if (i === undefined) return;
    const pl = placed[i];
    if (pl.seat.status === 'available') onPick(pl.seat);
  };
  useEffect(() => () => void (document.body.style.cursor = 'default'), []);

  const mat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.02 }), []);
  const armMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#1b1a1f', roughness: 0.5, metalness: 0.2 }), []);
  const haloMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#57b56f', transparent: true, opacity: 0.45, toneMapped: false, depthWrite: false }), []);
  useEffect(
    () => () => {
      mat.dispose();
      armMat.dispose();
      haloMat.dispose();
    },
    [mat, armMat, haloMat],
  );

  return (
    <group>
      <instancedMesh ref={cushions} args={[geo.cushion, mat, placed.length]} onPointerMove={move} onPointerOut={out} onClick={click} />
      <instancedMesh ref={backs} args={[geo.back, mat, placed.length]} onPointerMove={move} onPointerOut={out} onClick={click} />
      <instancedMesh ref={arms} args={[geo.arm, armMat, placed.length * 2]} raycast={() => null} />
      {wideCount > 0 && <instancedMesh ref={rests} args={[geo.rest, mat, wideCount]} raycast={() => null} />}
      <instancedMesh ref={halos} args={[geo.halo, haloMat, 20]} raycast={() => null} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/*  Room                                                               */
/* ------------------------------------------------------------------ */

function screenTexture(title: string, backdropUrl?: string, onReady?: () => void) {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 544;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  g.addColorStop(0, '#1d2a3a');
  g.addColorStop(1, '#3a1f1a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = '600 72px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, canvas.width / 2, canvas.height / 2 + 24, canvas.width - 120);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (backdropUrl) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      // cover-fit the backdrop into the 2.35:1 screen
      const r = Math.max(canvas.width / img.width, canvas.height / img.height);
      const w = img.width * r;
      const h = img.height * r;
      ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      tex.needsUpdate = true;
      onReady?.();
    };
    img.src = backdropUrl;
  }
  return tex;
}

/** A gently curved screen, like a real auditorium's */
function curvedPlane(w: number, h: number, sag: number) {
  const g = new THREE.PlaneGeometry(w, h, 48, 1);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (w / 2);
    pos.setZ(i, sag * x * x);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

function Room({ width, depth, height, steps, focusZ, title, backdropUrl }: { width: number; depth: number; height: number; steps: Step[]; focusZ: number; title: string; backdropUrl?: string }) {
  const invalidate = useThree((s) => s.invalidate);
  const tex = useMemo(() => screenTexture(title, backdropUrl, invalidate), [title, backdropUrl, invalidate]);
  const roomW = width + 1.6;
  const screenW = Math.min(roomW - 3, Math.max(8, width * 0.86));
  const screenH = screenW / 2.35;
  const front = SCREEN_Z;
  const back = depth + 3;
  const ceiling = Math.max(height + 4.8, 1.6 + screenH + 1.6);
  const screenY = 1.5 + screenH / 2;

  const textures = useMemo(
    () => ({
      floor: carpet([roomW / 2, (back - front) / 2]),
      wall: fabric([(back - front) / 2, ceiling / 2]),
      curtain: curtain(),
    }),
    [roomW, back, front, ceiling],
  );
  useEffect(() => () => Object.values(textures).forEach((t) => t.dispose()), [textures]);
  useEffect(() => () => tex.dispose(), [tex]);

  const screenGeo = useMemo(() => curvedPlane(screenW, screenH, 0.45), [screenW, screenH]);
  const frameGeo = useMemo(() => curvedPlane(screenW + 0.5, screenH + 0.5, 0.45), [screenW, screenH]);
  useEffect(
    () => () => {
      screenGeo.dispose();
      frameGeo.dispose();
    },
    [screenGeo, frameGeo],
  );
  const curtainW = Math.max(0.6, (roomW - screenW) / 2 - 0.3);

  return (
    <group>
      {/* Screen, masking, curtains and stage */}
      <mesh geometry={frameGeo} position={[0, screenY, front - 0.03]}>
        <meshBasicMaterial color="#040404" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={screenGeo} position={[0, screenY, front]}>
        <meshBasicMaterial map={tex} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={`curtain-${side}`} position={[side * (screenW / 2 + 0.25 + curtainW / 2), (ceiling - 0.6) / 2, front + 0.35]}>
          <planeGeometry args={[curtainW, ceiling - 0.6]} />
          <meshStandardMaterial map={textures.curtain} roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, 0.35, front + 0.9]}>
        <boxGeometry args={[roomW, 0.7, 1.6]} />
        <meshStandardMaterial color="#120d10" roughness={0.9} />
      </mesh>
      {/* Light spill from the screen */}
      <pointLight position={[0, screenY, front + 2]} intensity={45} distance={depth + 18} decay={1.4} color="#cfd8ff" />

      {/* Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, (front + back) / 2]}>
        <planeGeometry args={[roomW, back - front]} />
        <meshStandardMaterial map={textures.floor} roughness={1} />
      </mesh>
      <StadiumSteps steps={steps} focusZ={focusZ} carpetTex={textures.floor} />

      {/* Walls and ceiling */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[(side * roomW) / 2, ceiling / 2 - 0.5, (front + back) / 2]} rotation={[0, (-side * Math.PI) / 2, 0]}>
          <planeGeometry args={[back - front, ceiling + 1]} />
          <meshStandardMaterial map={textures.wall} roughness={1} />
        </mesh>
      ))}
      <mesh position={[0, ceiling / 2 - 0.5, back]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[roomW, ceiling + 1]} />
        <meshStandardMaterial map={textures.wall} roughness={1} />
      </mesh>
      <mesh position={[0, ceiling, (front + back) / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[roomW, back - front]} />
        <meshStandardMaterial color="#0b090b" roughness={1} />
      </mesh>

      {/* Projection window and a faint beam toward the screen */}
      <mesh position={[0, ceiling - 1.1, back - 0.02]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[1.1, 0.5]} />
        <meshBasicMaterial color="#e8eeff" toneMapped={false} />
      </mesh>
      <ProjectorBeam from={[0, ceiling - 1.1, back - 0.1]} to={[0, screenY, front]} spread={screenW * 0.46} />

      {/* Wall sconces */}
      {Array.from({ length: Math.max(3, Math.round((back - front) / 4)) }).map((_, k, arr) => {
        const z = front + 2 + (k * (back - front - 3)) / (arr.length - 1 || 1);
        return [-1, 1].map((side) => (
          <mesh key={`${k}-${side}`} position={[side * (roomW / 2 - 0.02), 2.4 + Math.max(0, z / Math.max(depth, 1)) * height * 0.7, z]} rotation={[0, (-side * Math.PI) / 2, 0]}>
            <planeGeometry args={[0.7, 0.16]} />
            <meshBasicMaterial color="#ffb36b" toneMapped={false} transparent opacity={0.9} />
          </mesh>
        ));
      })}

      {/* Exit signs by the front doors */}
      {[-1, 1].map((side) => (
        <mesh key={`exit-${side}`} position={[side * (roomW / 2 - 0.03), 2.6, front + 1.6]} rotation={[0, (-side * Math.PI) / 2, 0]}>
          <planeGeometry args={[0.6, 0.22]} />
          <meshBasicMaterial color="#2fdc6b" toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/** A curved, carpeted tier for each row, with amber step lights at both ends and rails between classes */
function StadiumSteps({ steps, focusZ, carpetTex }: { steps: Step[]; focusZ: number; carpetTex: THREE.Texture }) {
  const built = useMemo(() => {
    return steps.map((st) => {
      // Annular sector in the floor plane, extruded up to the row's height
      const h = Math.max(0.02, st.y);
      const shape = new THREE.Shape();
      const n = 24;
      for (let k = 0; k <= n; k++) {
        const a = -st.span + (2 * st.span * k) / n;
        const px = st.r1 * Math.sin(a);
        const pz = focusZ + st.r1 * Math.cos(a);
        if (k === 0) shape.moveTo(px, -pz);
        else shape.lineTo(px, -pz);
      }
      for (let k = n; k >= 0; k--) {
        const a = -st.span + (2 * st.span * k) / n;
        shape.lineTo(st.r0 * Math.sin(a), -(focusZ + st.r0 * Math.cos(a)));
      }
      const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 1 });
      geo.rotateX(-Math.PI / 2);
      // step lights near both ends of the front edge
      const lightA = st.span - 0.04;
      const lights = [-lightA, lightA].map((a) => new THREE.Vector3((st.r0 + 0.08) * Math.sin(a), h + 0.012, focusZ + (st.r0 + 0.08) * Math.cos(a)));
      let rail: THREE.TubeGeometry | null = null;
      if (st.rail) {
        const pts = Array.from({ length: 33 }, (_, k) => {
          const a = -st.span * 0.95 + (1.9 * st.span * k) / 32;
          return new THREE.Vector3((st.r0 + 0.12) * Math.sin(a), h + 0.55, focusZ + (st.r0 + 0.12) * Math.cos(a));
        });
        rail = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.025, 6);
      }
      return { geo, lights, rail, rot: [lightA, -lightA] };
    });
  }, [steps, focusZ]);
  useEffect(
    () => () =>
      built.forEach((b) => {
        b.geo.dispose();
        b.rail?.dispose();
      }),
    [built],
  );

  return (
    <group>
      {built.map((b, i) => (
        <group key={i}>
          <mesh geometry={b.geo} raycast={() => null}>
            <meshStandardMaterial map={carpetTex} color="#c9b5b8" roughness={1} />
          </mesh>
          {b.lights.map((p, k) => (
            <mesh key={k} position={p} rotation={[0, k === 0 ? -b.rot[1] : -b.rot[0], 0]} raycast={() => null}>
              <boxGeometry args={[0.45, 0.02, 0.05]} />
              <meshBasicMaterial color="#ffae4a" toneMapped={false} />
            </mesh>
          ))}
          {b.rail && (
            <mesh geometry={b.rail} raycast={() => null}>
              <meshStandardMaterial color="#8a8f99" metalness={0.8} roughness={0.3} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

/** Row letters at both ends of every row */
function RowLabels({ ends }: { ends: RowEnd[] }) {
  return (
    <group>
      {ends.flatMap((e) =>
        (['left', 'right'] as const).map((side) => {
          const p = e[side];
          const out = side === 'left' ? -0.55 : 0.55;
          return (
            <sprite key={`${e.row}-${side}`} position={[p.x + out, p.y + 0.95, p.z]} scale={[0.42, 0.42, 1]} raycast={() => null}>
              <spriteMaterial map={letterTexture(e.row)} transparent depthWrite={false} toneMapped={false} />
            </sprite>
          );
        }),
      )}
    </group>
  );
}

function ProjectorBeam({ from, to, spread }: { from: [number, number, number]; to: [number, number, number]; spread: number }) {
  const { geometry, position, quaternion } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const len = a.distanceTo(b);
    const g = new THREE.ConeGeometry(spread, len, 32, 1, true);
    g.translate(0, -len / 2, 0);
    const dir = b.clone().sub(a).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    return { geometry: g, position: a, quaternion: q };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from[0], from[1], from[2], to[0], to[1], to[2], spread]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} position={position} quaternion={quaternion} raycast={() => null}>
      <meshBasicMaterial color="#b8c8ff" transparent opacity={0.035} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/*  Camera                                                             */
/* ------------------------------------------------------------------ */

export type CameraView = 'overview' | 'back' | 'side' | 'seat';

function Rig({ view, room, seatView }: { view: CameraView; room: { width: number; depth: number; height: number }; seatView: number[] | null }) {
  const ref = useRef<CameraControls>(null);
  const first = useRef(true);
  const size = useThree((s) => s.size);
  // The canvas can measure 0×0 on its first frame; never frame the camera from that
  const aspect = size.width > 0 && size.height > 0 ? size.width / size.height : 0;
  const invalidate = useThree((s) => s.invalidate);
  const views = useMemo(() => {
    if (!aspect) return null;
    const vfov = (42 * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const fit = (room.width / 2 + 0.8) / Math.tan(hfov / 2);
    // Portrait phones would have to pull far back to fit the width; crop the side aisles instead
    const dist = Math.max(room.depth + 8, fit * (aspect < 1 ? 0.72 : 0.95));
    const screenMid = 1.5 + Math.max(8, room.width * 0.86) / 2.35 / 2;
    return {
      overview: [0, room.height + dist * 0.45, room.depth * 0.45 + dist * 0.8, 0, 0.8, room.depth * 0.3],
      back: [0, room.height + 2.4, room.depth + 1.8, 0, screenMid * 0.8, SCREEN_Z],
      side: [room.width / 2 - 0.6, room.height * 0.6 + 3.5, room.depth * 0.25, -room.width * 0.15, 0.6, room.depth * 0.55],
      intro: [0, room.height + dist * 0.9, room.depth + dist * 1.3, 0, 0.8, room.depth * 0.3],
    };
  }, [aspect, room]);
  useEffect(() => {
    const c = ref.current;
    if (!c || !views) return;
    const target = view === 'seat' && seatView ? seatView : views[view === 'seat' ? 'overview' : view];
    if (first.current) {
      // Fly in from the back of the hall on first view
      const s = views.intro;
      c.setLookAt(s[0], s[1], s[2], s[3], s[4], s[5], false);
      first.current = false;
    }
    c.setLookAt(target[0], target[1], target[2], target[3], target[4], target[5], true).then(() => invalidate());
    invalidate();
    if (view === 'seat') {
      c.minDistance = c.maxDistance = c.distance;
    } else {
      c.minDistance = 2;
      c.maxDistance = 90;
    }
  }, [view, views, seatView, invalidate]);
  return (
    <CameraControls
      ref={ref}
      makeDefault
      smoothTime={0.7}
      minPolarAngle={Math.PI * 0.12}
      maxPolarAngle={Math.PI * 0.49}
      minAzimuthAngle={-Math.PI * 0.45}
      maxAzimuthAngle={Math.PI * 0.45}
      dollyToCursor
      truckSpeed={0}
    />
  );
}

/** Renders frames for a couple of seconds after mount and whenever deps change, so camera moves and
 *  late layout changes always reach the screen while the canvas otherwise renders on demand. */
function Kick({ deps }: { deps: unknown[] }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let n = 0;
    let raf = 0;
    const tick = () => {
      invalidate();
      if (++n < 120) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return null;
}

/** Mounts once the WebGL root exists; reveals the canvas after its first rendered frame. */
function Ready({ onReady }: { onReady: () => void }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    invalidate();
    const raf = requestAnimationFrame(() => requestAnimationFrame(onReady));
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/* ------------------------------------------------------------------ */
/*  Public component                                                   */
/* ------------------------------------------------------------------ */

export type Auditorium3DProps = {
  layout: SeatLayout;
  /** colour per seat class id */
  tierColor: Record<string, string>;
  selected: string[];
  onPick: (seat: Seat) => void;
  title: string;
  backdropUrl?: string;
  view: CameraView;
  /** seat to view the screen from */
  focusSeat?: string | null;
};

export default function Auditorium3D({ layout, tierColor, selected, onPick, title, backdropUrl, view, focusSeat }: Auditorium3DProps) {
  const { placed, steps, ends, focusZ, depth, height, width } = useMemo(() => place(layout), [layout]);
  const sel = useMemo(() => new Set(selected), [selected]);
  const [hovered, setHovered] = useState<Placed | null>(null);
  const [ready, setReady] = useState(false);

  // The canvas measures its container with a ResizeObserver, which can miss the first layout when it
  // mounts during a transition. A synthetic resize makes it measure again.
  useEffect(() => {
    const t1 = setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
    const t2 = setTimeout(() => window.dispatchEvent(new Event('resize')), 400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  const room = useMemo(() => ({ width, depth, height }), [width, depth, height]);
  const seatView = useMemo(() => {
    const p = placed.find((x) => x.seat.id === focusSeat) ?? placed.find((x) => sel.has(x.seat.id));
    if (!p) return null;
    const eye = p.y + (p.wide ? 1.0 : 1.18);
    const screenH = Math.max(8, width * 0.86) / 2.35;
    // eye height in the seat, looking at the centre of the screen
    return [p.x, eye, p.z + 0.05, 0, 1.5 + screenH / 2, SCREEN_Z];
  }, [placed, focusSeat, sel, width]);

  return (
    <div className="relative h-full w-full" style={{ background: '#0b0a0b' }}>
      <Canvas
        frameloop="demand"
        resize={{ scroll: false, debounce: 0 }}
        dpr={[1, 1.75]}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        camera={{ fov: 42, near: 0.1, far: 400, position: [0, height + 20, depth + 40] }}
        style={{ opacity: ready ? 1 : 0, transition: 'opacity 500ms ease' }}
        aria-label={`3D view of the auditorium for ${title}`}
      >
        <color attach="background" args={['#0b0a0b']} />
        <fog attach="fog" args={['#0b0a0b', depth * 1.6 + 60, depth * 3 + 220]} />
        <ambientLight intensity={0.75} />
        <hemisphereLight args={['#d6dcff', '#3a2418', 0.85]} />
        <directionalLight position={[3, 16, depth + 8]} intensity={1.05} />
        <directionalLight position={[-6, 8, -2]} intensity={0.35} color="#ffd2a8" />

        <Room width={width} depth={depth} height={height} steps={steps} focusZ={focusZ} title={title} backdropUrl={backdropUrl} />
        <Seats placed={placed} colors={tierColor} selected={sel} onPick={onPick} onHover={setHovered} />
        <RowLabels ends={ends} />

        {hovered && view !== 'seat' && (
          <Html position={[hovered.x, hovered.y + 1.3, hovered.z]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
            <div className="whitespace-nowrap rounded-md border border-line-strong bg-panel-3/95 px-2.5 py-1.5 text-[11.5px] text-cream shadow-xl">
              <span className="font-semibold">{hovered.seat.id}</span> · {hovered.tierLabel} · {inr(hovered.price)}
            </div>
          </Html>
        )}

        <Rig view={view} room={room} seatView={seatView} />
        <Kick deps={[view, room, seatView]} />
        <Ready onReady={() => setReady(true)} />
      </Canvas>
    </div>
  );
}
