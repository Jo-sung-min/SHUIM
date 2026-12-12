"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import EmotionOrb from "@/components/EmotionOrb";
import { orbMaterial } from "@/lib/beach/orb-shader";
import { ORB_KINDS, type OrbMood } from "@/lib/emotion-orbs";
import styles from "./OrbFound.module.css";

/** The keepsake SVG doubles as a fallback on devices with no spare WebGL context. */
export default function OrbJewel({ mood }: { mood: OrbMood }) {
  const host = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState(false);
  useEffect(() => {
    const holder = host.current;
    if (!holder) return;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2", { alpha: true, depth: false, powerPreference: "low-power" });
    if (!context) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true });
    } catch { return; }
    const size = Math.min(384, Math.ceil(238 * (window.devicePixelRatio || 1)));
    renderer.setSize(size, size, false);
    const camera = new THREE.OrthographicCamera(-.5, .5, .5, -.5, .1, 2);
    camera.position.z = 1;
    const material = orbMaterial(new THREE.Color(ORB_KINDS[mood].body));
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(), material);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0, last = -Infinity, failed = false;
    const fallback = () => {
      failed = true;
      cancelAnimationFrame(frame);
      canvas.remove();
      setLit(false);
    };
    renderer.debug.onShaderError = fallback;
    canvas.addEventListener("webglcontextlost", fallback);
    const draw = (now: number) => {
      if (failed || document.hidden) return;
      if (now - last >= 1000 / 24) {
        last = now;
        material.uniforms.uTime.value = motion.matches ? 1.6 : now / 1000;
        renderer.render(quad, camera);
        if (failed) return;
        if (!canvas.parentNode) { holder.prepend(canvas); setLit(true); }
      }
      if (!motion.matches) frame = requestAnimationFrame(draw);
    };
    const restart = () => {
      cancelAnimationFrame(frame);
      last = -Infinity;
      frame = requestAnimationFrame(draw);
    };
    motion.addEventListener("change", restart);
    document.addEventListener("visibilitychange", restart);
    restart();
    return () => {
      motion.removeEventListener("change", restart);
      document.removeEventListener("visibilitychange", restart);
      canvas.removeEventListener("webglcontextlost", fallback);
      cancelAnimationFrame(frame);
      canvas.remove();
      quad.geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }, [mood]);
  return <div className={styles.orb} aria-hidden="true">
    <div ref={host} className={styles.gem}>
      <EmotionOrb mood={mood} size={122} symbolOnly={lit} glow={!lit} />
    </div>
  </div>;
}
