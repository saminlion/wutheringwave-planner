<template>
  <!-- One stroke icon set (24 grid, 2px round stroke, currentColor). The app loads no icon font,
       so `<i class="fas …">` renders nothing — use this instead. -->
  <svg class="ic" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" :stroke-width="stroke"
       stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <template v-for="(s, i) in ICONS[name] || []" :key="i">
      <circle v-if="s[0] === 'c'" :cx="s[1]" :cy="s[2]" :r="s[3]" :fill="s[4] ? 'currentColor' : 'none'" :stroke="s[4] ? 'none' : null" />
      <rect v-else-if="s[0] === 'r'" :x="s[1]" :y="s[2]" :width="s[3]" :height="s[4]" :rx="s[5]" />
      <path v-else :d="s[1]" />
    </template>
  </svg>
</template>

<script>
const dots = (x) => [5, 12, 19].map((y) => ['c', x, y, 1.6, true]);
export const ICONS = {
  pencil: [['p', 'M12 20h9'], ['p', 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z']],
  check: [['p', 'M20 6 9 17l-5-5']],
  x: [['p', 'M18 6 6 18'], ['p', 'm6 6 12 12']],
  plus: [['p', 'M12 5v14'], ['p', 'M5 12h14']],
  minus: [['p', 'M5 12h14']],
  grip: [...dots(9), ...dots(15)],
  undo: [['p', 'M9 14 4 9l5-5'], ['p', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11']],
  up: [['p', 'm5 12 7-7 7 7'], ['p', 'M12 19V5']],
  down: [['p', 'M12 5v14'], ['p', 'm19 12-7 7-7-7']],
  top: [['p', 'M5 3h14'], ['p', 'm18 13-6-6-6 6'], ['p', 'M12 7v14']],
  trash: [['p', 'M3 6h18'], ['p', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6'], ['p', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'], ['p', 'M10 11v6'], ['p', 'M14 11v6']],
  search: [['c', 11, 11, 7], ['p', 'm20 20-3.5-3.5']],
  chevronDown: [['p', 'm6 9 6 6 6-6']],
  chevronUp: [['p', 'm18 15-6-6-6 6']],
  chevronRight: [['p', 'm9 18 6-6-6-6']],
  menu: [['p', 'M4 6h16'], ['p', 'M4 12h16'], ['p', 'M4 18h16']],
  // synthesis = made from the tier below
  craft: [['p', 'm17 11-5-5-5 5'], ['p', 'm17 18-5-5-5 5']],
  // decomposition = broken down from the tier above
  breakdown: [['p', 'm7 6 5 5 5-5'], ['p', 'm7 13 5 5 5-5']],
  alert: [['c', 12, 12, 10], ['p', 'M12 7v6'], ['p', 'M12 16.5h.01']],
  checkCircle: [['c', 12, 12, 10], ['p', 'm8 12 3 3 5-6']],
  calendar: [['r', 3, 4, 18, 18, 2], ['p', 'M16 2v4'], ['p', 'M8 2v4'], ['p', 'M3 10h18']],
  crown: [['p', 'M2 6l4 12h12l4-12-6 5-4-7-4 7-6-5Z'], ['p', 'M6 21h12']],
  leaf: [['p', 'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z'], ['p', 'M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12']],
  history: [['p', 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8'], ['p', 'M3 3v5h5'], ['p', 'M12 7v5l4 2']],
  lock: [['r', 4, 11, 16, 10, 2], ['p', 'M8 11V7a4 4 0 0 1 8 0v4']],
  eye: [['p', 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z'], ['c', 12, 12, 3]],
  eyeOff: [['p', 'M10.7 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-2.2 3.1'], ['p', 'M6.6 6.6A17.6 17.6 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6'], ['p', 'M9.9 9.9a3 3 0 0 0 4.2 4.2'], ['p', 'm2 2 20 20']],
  box: [['p', 'M21 8 12 3 3 8v8l9 5 9-5Z'], ['p', 'm3 8 9 5 9-5'], ['p', 'M12 13v8']],
  swap: [['p', 'm16 3 4 4-4 4'], ['p', 'M20 7H4'], ['p', 'm8 21-4-4 4-4'], ['p', 'M4 17h16']],
  fire: [['p', 'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5Z']],
  arrowRight: [['p', 'M5 12h14'], ['p', 'm12 5 7 7-7 7']],
};
</script>

<script setup>
defineProps({ name: { type: String, required: true }, size: { type: [Number, String], default: 16 }, stroke: { type: [Number, String], default: 2 } });
</script>

<style>
.ic { display: inline-block; flex: none; vertical-align: -0.15em; }
</style>
