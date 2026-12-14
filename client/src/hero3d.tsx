/*
 * 首页 3D 小碗 —— three 本体手写场景。
 * 用户清单里的 R3F + Drei 因 @types/react-reconciler 版本冲突装不上（2026-12-14 实测），
 * 不硬凑，改用清单同源的 three 直接渲染：奶油碗 + 汤面配料 + 筷子 + 蒸汽，缓慢漂浮转动。
 * 装饰层：pointer-events-none、离屏/切后台暂停、prefers-reduced-motion 只渲染一帧、WebGL 失败自动隐藏。
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";

export function HeroBowl({ className }: { className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return; // WebGL 不可用就当没有这层装饰，首页照常
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    host.appendChild(renderer.domElement);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
    camera.position.set(0, 1.55, 5.6);
    camera.lookAt(0, 0.05, 0);

    scene.add(new THREE.HemisphereLight(0xf5f0ff, 0x4c1d95, 1.15));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(3, 5, 4);
    scene.add(key);
    const rim = new THREE.PointLight(0xa3e635, 14, 12);
    rim.position.set(-3.4, 1.6, -1.5);
    scene.add(rim);

    const group = new THREE.Group();
    scene.add(group);

    const disposables: { dispose: () => void }[] = [];
    const track = <T extends { dispose: () => void }>(x: T): T => {
      disposables.push(x);
      return x;
    };

    /* 碗身：Lathe 剖面，奶油白釉面 */
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(0.02, -0.62),
      new THREE.Vector2(0.52, -0.62),
      new THREE.Vector2(0.58, -0.5),
      new THREE.Vector2(0.95, -0.28),
      new THREE.Vector2(1.28, 0.22),
      new THREE.Vector2(1.38, 0.56),
      new THREE.Vector2(1.3, 0.6),
      new THREE.Vector2(1.18, 0.3),
      new THREE.Vector2(0.9, -0.05),
      new THREE.Vector2(0.02, -0.12),
    ];
    const bowl = new THREE.Mesh(
      track(new THREE.LatheGeometry(profile, 56)),
      track(
        new THREE.MeshPhysicalMaterial({
          color: 0xfff3e2,
          roughness: 0.32,
          clearcoat: 0.65,
          clearcoatRoughness: 0.35,
          side: THREE.DoubleSide,
        }),
      ),
    );
    group.add(bowl);

    /* 碗沿红圈 */
    const rimRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(1.345, 0.035, 14, 64)),
      track(new THREE.MeshStandardMaterial({ color: 0x6c2bd9, roughness: 0.4 })),
    );
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = 0.575;
    group.add(rimRing);

    /* 汤面 */
    const soup = new THREE.Mesh(
      track(new THREE.CircleGeometry(1.2, 48)),
      track(new THREE.MeshStandardMaterial({ color: 0xff8a3d, roughness: 0.25 })),
    );
    soup.rotation.x = -Math.PI / 2;
    soup.position.y = 0.47;
    group.add(soup);

    /* 配料：青菜叶、番茄、荷包蛋 */
    const leafMat = track(new THREE.MeshStandardMaterial({ color: 0x2f9e5f, roughness: 0.55 }));
    const tomatoMat = track(
      new THREE.MeshPhysicalMaterial({ color: 0xd92b1c, roughness: 0.25, clearcoat: 0.7 }),
    );
    const eggMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 }));
    const yolkMat = track(new THREE.MeshStandardMaterial({ color: 0xf5a300, roughness: 0.35 }));

    const toppings: [THREE.Material, number, number, number, number, number][] = [
      // 材质, x, z, 半径, y 缩放, y 位置
      [leafMat, -0.55, 0.28, 0.3, 0.32, 0.5],
      [leafMat, -0.2, -0.52, 0.26, 0.32, 0.5],
      [leafMat, 0.62, -0.3, 0.24, 0.32, 0.5],
      [tomatoMat, 0.38, 0.42, 0.27, 0.72, 0.52],
      [tomatoMat, -0.68, -0.28, 0.23, 0.72, 0.52],
      [eggMat, 0.05, 0.05, 0.42, 0.3, 0.5],
    ];
    for (const [mat, x, z, r, sy, y] of toppings) {
      const m = new THREE.Mesh(track(new THREE.SphereGeometry(r, 28, 20)), mat);
      m.position.set(x, y, z);
      m.scale.y = sy;
      group.add(m);
    }
    const yolk = new THREE.Mesh(track(new THREE.SphereGeometry(0.19, 24, 18)), yolkMat);
    yolk.position.set(0.05, 0.6, 0.05);
    yolk.scale.y = 0.62;
    group.add(yolk);

    /* 筷子：两根细长圆柱，斜搭碗沿 */
    const stickMat = track(new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.6 }));
    for (const dz of [-0.09, 0.09]) {
      const stick = new THREE.Mesh(track(new THREE.CylinderGeometry(0.028, 0.042, 2.7, 12)), stickMat);
      stick.position.set(0.55, 0.95, dz - 0.15);
      stick.rotation.z = Math.PI / 2 - 0.42;
      stick.rotation.y = -0.18;
      group.add(stick);
    }

    /* 蒸汽：三条半透明弯管，循环上飘淡出 */
    const steams: THREE.Mesh<THREE.TubeGeometry, THREE.MeshBasicMaterial>[] = [];
    for (let i = 0; i < 3; i++) {
      const x = -0.45 + i * 0.45;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, 0.75, 0),
        new THREE.Vector3(x + 0.14, 1.1, 0),
        new THREE.Vector3(x - 0.12, 1.45, 0),
        new THREE.Vector3(x + 0.08, 1.8, 0),
      ]);
      const mat = track(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.4,
          depthWrite: false,
        }),
      );
      const steam = new THREE.Mesh(track(new THREE.TubeGeometry(curve, 24, 0.045, 8)), mat);
      steams.push(steam);
      group.add(steam);
    }

    /* 地面软影 */
    const shadowMat = track(
      new THREE.MeshBasicMaterial({ color: 0x2a0a4a, transparent: true, opacity: 0.22, depthWrite: false }),
    );
    const shadow = new THREE.Mesh(track(new THREE.CircleGeometry(1.25, 40)), shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -1.05;
    scene.add(shadow);

    group.rotation.x = 0.08;

    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let pointerX = 0;
    let pointerY = 0;
    const onPointer = (e: PointerEvent) => {
      pointerX = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerY = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onPointer, { passive: true });

    let visible = true;
    const io = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? true;
    });
    io.observe(host);

    const clock = new THREE.Clock();
    let raf = 0;
    const render = () => {
      const t = clock.getElapsedTime();
      group.position.y = Math.sin(t * 1.5) * 0.09;
      group.rotation.y = Math.sin(t * 0.45) * 0.38 + pointerX * 0.22;
      group.rotation.x = 0.08 + pointerY * 0.07;
      const bob = (Math.sin(t * 1.5) + 1) / 2;
      shadow.scale.setScalar(1 - bob * 0.1);
      shadowMat.opacity = 0.24 - bob * 0.06;
      steams.forEach((steam, i) => {
        const phase = (t * 0.42 + i / 3) % 1;
        steam.position.y = phase * 0.4;
        steam.material.opacity = 0.42 * (1 - phase) * Math.min(1, phase * 5);
      });
      renderer.render(scene, camera);
    };
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (visible && !document.hidden) render();
    };
    if (reduce) {
      render();
    } else {
      loop();
    }

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onPointer);
      for (const d of disposables) d.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={hostRef} aria-hidden className={`pointer-events-none ${className ?? ""}`} />;
}
