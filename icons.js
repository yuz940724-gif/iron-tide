'use strict';
const paths = {
  patrol: 'M18 5A9 9 0 1 0 21 14M18 2v5h-5M8 13l8-5-3 9-1-4z',
  return: 'M3 20h18M4 10l5 1 5-7 2 1-2 7 6 2-1 2-12-2z',
  aim: 'M12 2v5m0 10v5M2 12h5m10 0h5M12 4a8 8 0 1 0 .1 0ZM12 11v2',
  book: 'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
  sound: 'M3 9v6h4l6 5V4L7 9ZM16 8q4 4 0 8m3-11q6 7 0 14',
  muted: 'M3 9v6h4l6 5V4L7 9ZM17 9l5 6m0-6-5 6',
  full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  tree: 'M9 3h6v5H9zM3 16h6v5H3zm12 0h6v5h-6zM12 8v4m-6 4v-4h12v4',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  forward: 'M4 5l7 7-7 7m9-14 7 7-7 7',
  pause: 'M7 5v14M17 5v14',
  close: 'M5 5l14 14M5 19 19 5',
  ok: 'M3 12l6 6L21 5',
  funds: 'M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5',
  power: 'M14 2 4 14h7l-1 8L20 10h-7z',
  troop: 'M3 20v-3q0-4 6-4t6 4v3M9 4a3 3 0 1 0 .01 0M16 5q6 3 0 6m2 3q4 1 3 6',
  build: 'M3 21V9l8 4V9l6 3V3h4v18zM7 17v1m5-1v1m5-1v1',
  shield: 'M12 2 3 6q0 13 9 16 9-3 9-16zM8 11l4-2 4 2m-8 4 4-2 4 2',
  infantry: 'M3 14v-2a9 9 0 0 1 18 0v2zM9 4v4m6-4v4M6 15v3l4 3h4l4-3v-3',
  armor: 'M3 14h17l2 3-3 4H5l-3-4zM6 13l2-6h7l2 6m-1-5 6-3M6 17h12',
  sea: 'M3 20q3-3 6 0t6 0t6 0M6 16 3 12l9-3 9 3-3 4M7 10V6h10v4M12 6V2',
  base: 'M3 11l9-8 9 8m-16-1v11h5v-7h4v7h5V10',
  stop: 'M5 5h14v14H5z',
  box: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M8 8h8v8H8z',
  flag: 'M5 22V4q4-3 8 0t8 0v10q-4 3-8 0t-8 0',
  repair: 'M20 4a6 6 0 0 1-7 8L6 21a2 2 0 0 1-3-3l9-8a6 6 0 0 1 6-8l-4 4 3 2z',
  sell: 'M18 6H9a3 3 0 0 0 0 6h6a3 3 0 0 1 0 6H6M12 2v20',
  scan: 'M19 5a10 10 0 1 0 3 8M14 7a6 6 0 1 0 4 7M12 12 21 3',
  strike: 'M5 16Q10 3 22 2q-1 12-14 17zM9 10H4l-2 4h4m8 2v4l-4 2v-4M5 19l-3 3',
  save: 'M4 3h13l4 4v14H3V3zm3 0v6h9V3m-9 18v-8h10v8',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 5v2',
  clock: 'M12 3a9 9 0 1 0 .1 0M12 7v6l3 2',
  target: 'M4 18 20 2m-7 1h7v7M3 8v13h13M8 15l5-5',
  rank: 'M3 5l9 5 9-5M3 11l9 5 9-5M3 17l9 5 9-5',
};
function icon(key) {
  return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="' + paths[key] + '"/></svg>';
}
function flag(i) {
  const star = (x, y, r, c = '#fff') =>
    '<polygon fill="' +
    c +
    '" points="' +
    Array.from({ length: 10 }, (_, j) => {
      let a = (j * Math.PI) / 5,
        l = j % 2 ? r * 0.4 : r;
      return x + Math.sin(a) * l + ',' + (y - Math.cos(a) * l);
    }).join(' ') +
    '"/>';
  let paths = [
    '<path fill="#df241b" d="M0 0h60v40H0z"/>' +
      [
        [10, 10, 6],
        [20, 4, 2],
        [24, 8, 2],
        [24, 14, 2],
        [20, 18, 2],
      ]
        .map((v) => star(...v, '#ffdf26'))
        .join(''),
    '<path fill="white" d="M0 0h60v40H0z"/>' +
      Array.from(
        { length: 7 },
        (_, i) => '<rect y="' + (i * 80) / 13 + '" width="60" height="3.08" fill="#c12b41"/>',
      ).join('') +
      '<rect width="28" height="21.54" fill="#253f7b"/>' +
      Array.from({ length: 9 }, (_, j) =>
        Array.from({ length: j % 2 ? 5 : 6 }, (_, k) =>
          star(2.5 + 4.55 * k + (j % 2 ? 2.2 : 0), 1.6 + 2.3 * j, 1.04),
        ).join(''),
      ).join(''),
    '<path fill="#131519" d="M0 0h60v40H0z"/><path fill="#de2a28" d="M0 13.3h60V40H0z"/><path fill="#ffcb2c" d="M0 26.7h60V40H0z"/>',
    '<path fill="#142f72" d="M0 0h60v40H0z"/><path stroke="white" stroke-width="8" d="M0 0l60 40M60 0 0 40"/><path stroke="#c72643" stroke-width="3" d="M0 0l60 40M60 0 0 40"/><path stroke="white" stroke-width="14" d="M30 0v40M0 20h60"/><path stroke="#d71d39" stroke-width="8" d="M30 0v40M0 20h60"/>',
  ];
  return '<svg class="flag" viewBox="0 0 60 40" aria-hidden="true">' + paths[i] + '</svg>';
}
