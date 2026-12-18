"use client";

import { useEffect, useRef } from "react";

type Particle = {
  arm: number;
  baseRadius: number;
  angle: number;
  speed: number;
  driftPhase: number;
  size: number;
  alpha: number;
  ambient: boolean;
  ax: number;
  ay: number;
  vx: number;
  vy: number;
};

export function BioParticles() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let visible = true;
    let rafId = 0;

    // Deterministic pseudo-random generator for clean initial composition
    let seed = 42071;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const particles: Particle[] = [];
    const total = 220;
    for (let i = 0; i < total; i++) {
      const ambient = i >= 165;
      const arm = i % 4;
      const t = rand();
      particles.push({
        arm,
        baseRadius: 0.08 + Math.pow(t, 0.78) * 0.44,
        angle: arm * (Math.PI / 2) + t * 2.55 + (rand() - 0.5) * 0.52,
        speed: (0.045 + (1 - t) * 0.085) * (rand() > 0.15 ? 1 : 0.65),
        driftPhase: rand() * Math.PI * 2,
        size: ambient ? 0.9 + rand() * 1.4 : 1.1 + rand() * 2.1,
        alpha: ambient ? 0.18 + rand() * 0.28 : 0.28 + rand() * 0.55,
        ambient,
        ax: rand(),
        ay: rand(),
        vx: (rand() - 0.5) * 0.00018,
        vy: (rand() - 0.5) * 0.00014,
      });
    }

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const io = new IntersectionObserver(
      (entries) => {
        visible = entries.some((e) => e.isIntersecting);
      },
      { threshold: 0.01 },
    );
    io.observe(canvas);

    const start = performance.now();
    const render = (now: number) => {
      const elapsed = (now - start) * 0.001;
      const isLight = document.documentElement.dataset.theme === "light";

      ctx.clearRect(0, 0, width, height);

      // Coalescence center slightly biased toward center-right behind the terminal preview
      const cx = width * 0.56;
      const cy = height * 0.48;
      const scale = Math.min(width * 0.72, height * 1.08);

      // Subtle luminous horizon arc along bottom edge (inspired by QuanLab atmosphere in emerald)
      const horizonGrad = ctx.createRadialGradient(
        width * 0.52,
        height * 1.16,
        scale * 0.1,
        width * 0.52,
        height * 1.04,
        scale * 1.05,
      );
      if (isLight) {
        horizonGrad.addColorStop(0, "rgba(13, 138, 109, 0.16)");
        horizonGrad.addColorStop(0.5, "rgba(16, 185, 129, 0.05)");
        horizonGrad.addColorStop(1, "rgba(16, 185, 129, 0)");
      } else {
        horizonGrad.addColorStop(0, "rgba(52, 211, 153, 0.22)");
        horizonGrad.addColorStop(0.45, "rgba(16, 185, 129, 0.08)");
        horizonGrad.addColorStop(1, "rgba(9, 14, 18, 0)");
      }
      ctx.fillStyle = horizonGrad;
      ctx.fillRect(0, 0, width, height);

      // Soft central bio-core glow
      const coreGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, scale * 0.55);
      if (isLight) {
        coreGrad.addColorStop(0, "rgba(13, 138, 109, 0.11)");
        coreGrad.addColorStop(1, "rgba(13, 138, 109, 0)");
      } else {
        coreGrad.addColorStop(0, "rgba(52, 211, 153, 0.14)");
        coreGrad.addColorStop(0.55, "rgba(16, 185, 129, 0.04)");
        coreGrad.addColorStop(1, "rgba(16, 185, 129, 0)");
      }
      ctx.fillStyle = coreGrad;
      ctx.fillRect(0, 0, width, height);

      // Compute current particle positions
      const coords: [number, number, number, number][] = [];
      const pulse = 0.88 + 0.12 * Math.sin(elapsed * 0.55);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        let x: number;
        let y: number;
        if (p.ambient) {
          if (!reducedMotion) {
            p.ax = (p.ax + p.vx + 1) % 1;
            p.ay = (p.ay + p.vy + 1) % 1;
          }
          x = p.ax * width;
          y = p.ay * height;
        } else {
          const theta = p.angle + (reducedMotion ? 0 : elapsed * p.speed);
          const breathe =
            1 + 0.09 * Math.sin(elapsed * 0.75 + p.driftPhase);
          const r = p.baseRadius * scale * pulse * breathe;
          const swirlOffset = Math.sin(theta * 2 + p.driftPhase) * 14;
          x = cx + Math.cos(theta) * (r * 1.18 + swirlOffset);
          y = cy + Math.sin(theta) * (r * 0.86 - swirlOffset * 0.5);
        }
        coords.push([x, y, p.size, p.alpha]);
      }

      // Faint molecular filaments connecting close vortex particles
      ctx.lineWidth = 0.75;
      for (let i = 0; i < 90; i++) {
        const [x1, y1] = coords[i];
        for (let j = i + 1; j < 90; j += 3) {
          const [x2, y2] = coords[j];
          const dx = x1 - x2;
          const dy = y1 - y2;
          const d2 = dx * dx + dy * dy;
          if (d2 < 3800) {
            const opacity = (1 - d2 / 3800) * (isLight ? 0.11 : 0.16);
            ctx.strokeStyle = isLight
              ? `rgba(10, 108, 85, ${opacity.toFixed(3)})`
              : `rgba(78, 211, 174, ${opacity.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          }
        }
      }

      // Draw glowing micro-particles
      for (let i = 0; i < coords.length; i++) {
        const [x, y, size, alpha] = coords[i];
        const a = isLight ? alpha * 0.65 : alpha;
        ctx.fillStyle = isLight
          ? i % 3 === 0
            ? `rgba(8, 119, 103, ${a.toFixed(3)})`
            : `rgba(16, 185, 129, ${a.toFixed(3)})`
          : i % 4 === 0
            ? `rgba(167, 243, 208, ${a.toFixed(3)})`
            : `rgba(52, 211, 153, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (now: number) => {
      if (visible) render(now);
      rafId = requestAnimationFrame(tick);
    };

    if (reducedMotion) {
      render(start);
    } else {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="bio-particles" aria-hidden="true" />;
}
