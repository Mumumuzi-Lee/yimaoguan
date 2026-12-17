<script setup>
// 背景落叶：稀疏、低透明度、缓慢飘落，只做氛围，不抢主体。
// 用确定性伪随机（而非 Math.random），保证每次加载的分布稳定、不抖动。
function rnd(i, k) {
  const x = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453
  return x - Math.floor(x)
}

const TONES = ['#d9b48a', '#c9a27c', '#e2c8a4'] // 干枯的浅杏色

const leaves = Array.from({ length: 10 }, (_, i) => ({
  id: i,
  x: 3 + rnd(i, 1) * 94, // 水平起点（%）
  dur: 28 + rnd(i, 2) * 20, // 落完一屏的秒数，越大越慢
  delay: -rnd(i, 3) * 48, // 负延迟：加载时叶子已散布在半空
  drift: -8 + rnd(i, 4) * 16, // 下落全程的水平漂移（vw）
  sway: 2 + rnd(i, 5) * 4, // 左右摆动幅度（vw）
  swayDur: 6 + rnd(i, 6) * 7,
  size: 20 + rnd(i, 7) * 16,
  op: 0.1 + rnd(i, 8) * 0.12, // 透明度 0.10–0.22
  blur: 0.4 + rnd(i, 9) * 1.4, // 朦胧感
  tilt: -30 + rnd(i, 11) * 60,
  tone: TONES[Math.floor(rnd(i, 10) * 3)],
}))
</script>

<template>
  <div class="leaves" aria-hidden="true">
    <span
      v-for="l in leaves"
      :key="l.id"
      class="fall"
      :style="{
        left: l.x + '%',
        animationDuration: l.dur + 's',
        animationDelay: l.delay + 's',
        '--drift': l.drift + 'vw',
      }"
    >
      <svg
        class="leaf"
        viewBox="0 0 40 64"
        :style="{
          width: l.size + 'px',
          opacity: l.op,
          filter: `blur(${l.blur}px)`,
          animationDuration: l.swayDur + 's',
          '--sway': l.sway + 'vw',
          '--tilt': l.tilt + 'deg',
        }"
      >
        <path d="M20 4C33 16 35 37 20 55C5 37 7 16 20 4Z" :fill="l.tone" />
        <path d="M20 9V61" stroke="#8a6b4a" stroke-width="0.9" fill="none" />
      </svg>
    </span>
  </div>
</template>

<style scoped>
.leaves {
  position: fixed;
  inset: 0;
  z-index: -1; /* 负层级：压在正文之下、底色之上 */
  overflow: hidden;
  pointer-events: none;
  /* 柔和光影：顶部一束暖光，底部一层极淡的暗角 */
  background:
    radial-gradient(120% 55% at 50% 0%, rgba(255, 252, 244, 0.9) 0%, rgba(255, 252, 244, 0) 62%),
    radial-gradient(100% 45% at 50% 100%, rgba(160, 138, 106, 0.07) 0%, rgba(160, 138, 106, 0) 70%);
}
.fall {
  position: absolute;
  top: -10vh;
  animation: leaf-fall linear infinite;
  will-change: transform;
}
.leaf {
  display: block;
  height: auto;
  animation: leaf-sway ease-in-out infinite alternate;
  transform-origin: 50% 50%;
}
@keyframes leaf-fall {
  from {
    transform: translate3d(0, 0, 0);
  }
  to {
    transform: translate3d(var(--drift), 118vh, 0);
  }
}
@keyframes leaf-sway {
  from {
    transform: translateX(calc(var(--sway) * -1)) rotate(calc(var(--tilt) - 26deg));
  }
  to {
    transform: translateX(var(--sway)) rotate(calc(var(--tilt) + 30deg));
  }
}
/* 窄屏再减一半，保持稀疏 */
@media (max-width: 560px) {
  .fall:nth-child(n + 6) {
    display: none;
  }
}
</style>
