import { keyframes, style } from '@vanilla-extract/css';

export const stage = style({
  position: 'relative',
  width: '100%',
  isolation: 'isolate',
  overflow: 'hidden',
  background: '#bddaea',
});

export const replay = style({
  position: 'absolute',
  left: 14,
  bottom: 14,
  display: 'grid',
  placeItems: 'center',
  width: 34,
  height: 34,
  border: 0,
  borderRadius: '50%',
  background: 'rgba(255,255,255,.92)',
  color: '#1f352d',
  cursor: 'pointer',
  ':hover': { background: 'white' },
  ':focus-visible': { outline: '3px solid #fff', outlineOffset: 2 },
  '@media': { '(prefers-reduced-motion: reduce)': { display: 'none' } },
});

// All parts land on their static styles. With motion disabled the two
// checklists already match, without an animation or a hidden control.
function motion(animation: string) {
  return style({
    transformBox: 'fill-box',
    transformOrigin: 'center',
    '@media': { '(prefers-reduced-motion: no-preference)': { animation } },
  });
}

const drift = keyframes({
  from: { transform: 'translateX(-15px)' },
  to: { transform: 'none' },
});
export const clouds = motion(`${drift} 4.5s ease-out both`);
export const birds = motion(`${drift} 3s .2s ease-in-out both`);
const makeRoom = keyframes({
  from: { transform: 'translate(27px,-9px) scale(1.12)' },
  to: { transform: 'none' },
});
export const computer = motion(
  `${makeRoom} .86s .65s cubic-bezier(.55,0,.15,1) both`
);
const reveal = keyframes({
  from: {
    opacity: 0,
    transform: 'translate(84px,110px) rotate(13deg) scale(.8)',
  },
  '65%': { opacity: 1, transform: 'translate(0,-6px) rotate(-2deg)' },
  to: { opacity: 1, transform: 'none' },
});
export const phone = motion(
  `${reveal} .95s .82s cubic-bezier(.2,.75,.3,1) both`
);
const slide = keyframes({
  from: { opacity: 0, transform: 'translateX(-80px)' },
  to: { opacity: 1, transform: 'none' },
});
export const arrive = motion(
  `${slide} .48s 1.78s cubic-bezier(.17,.74,.32,1) both`
);
const pulse = keyframes({
  from: { opacity: 0, transform: 'scale(1.4)' },
  '50%': { opacity: 0.35, transform: 'scale(.55)' },
  to: { opacity: 0, transform: 'scale(1.45)' },
});
export const ripple = style([
  motion(`${pulse} .68s 2.22s both`),
  { opacity: 0 },
]);
const check = keyframes({
  from: { opacity: 0, transform: 'scale(0)' },
  '62%': { opacity: 1, transform: 'scale(1.5)' },
  to: { opacity: 1, transform: 'none' },
});
export const tap = motion(`${check} .38s 2.55s both`);
export const received = motion(`${check} .44s 3.14s both`);
const finish = keyframes({
  from: { opacity: 0, transform: 'translateY(12px) scale(.9)' },
  to: { opacity: 1, transform: 'none' },
});
export const synced = style([
  motion(`${finish} .48s 3.62s cubic-bezier(.2,.9,.3,1.15) both`),
  { filter: 'drop-shadow(0 3px 4px #103b322b)' },
]);

const cross = keyframes({
  from: { transform: 'translate(273px,119px) rotate(-55deg) scale(.45)' },
  '50%': { transform: 'translate(354px,61px) rotate(-3deg) scale(1.1)' },
  to: { transform: 'translate(444px,109px) rotate(43deg) scale(.4)' },
});
const trail = keyframes({
  from: { opacity: 0, strokeDashoffset: 22 },
  '22%, 74%': { opacity: 1 },
  to: { opacity: 0, strokeDashoffset: 0 },
});
export const flight = style([
  motion(`${trail} 1s .96s linear both`),
  { opacity: 0, filter: 'drop-shadow(0 1px 3px #103b3259)' },
]);
export const plane = motion(`${cross} 1s .96s linear both`);
