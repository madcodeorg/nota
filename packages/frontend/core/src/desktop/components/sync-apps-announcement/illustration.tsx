import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react';
import { useId, useState } from 'react';

import * as styles from './illustration.css';
// Van Gogh, Wheat Field with Cypresses (1889), The Met Open Access, 436535.
// Bundle the same artwork as Nota's welcome page so setup works offline.
import wheatField from './wheat-field.jpg';

function TripNote({ phone = false }: { phone?: boolean }) {
  const width = phone ? 110 : 226;
  const left = phone ? 10 : 22;
  const height = phone ? 64 : 72;
  return (
    <g>
      <svg width={width} height={height} overflow="hidden">
        <image
          href={wheatField}
          x={-width * 0.05}
          y={-height * 0.18}
          width={width * 1.1}
          height={height * 1.3}
          preserveAspectRatio="xMidYMid slice"
        />
      </svg>
      <g transform={`translate(${left} ${height + (phone ? 23 : 24)})`}>
        <text
          fill="#202720"
          fontFamily="Lora, Georgia, serif"
          fontWeight="bold"
          fontSize={phone ? 13 : 18}
        >
          Provence
        </text>
        {['Book the train', 'Pack a camera', 'Visit Arles'].map((task, i) => (
          <g
            key={task}
            transform={`translate(0 ${(phone ? 13 : 11) + i * (phone ? 18 : 15)})`}
          >
            <rect width="9" height="9" rx="2.5" fill="white" stroke="#a2aaa4" />
            {i < 2 && (
              <g
                className={
                  i === 0 ? undefined : phone ? styles.tap : styles.received
                }
              >
                <rect
                  width="10"
                  height="10"
                  x="-.5"
                  y="-.5"
                  rx="2.5"
                  fill="#28755d"
                />
                <path
                  d="M2 4.5 4 6.5 7.3 2.5"
                  stroke="white"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  fill="none"
                />
              </g>
            )}
            <text x="15" y="8" fontSize={phone ? 9 : 10} fill="#434d47">
              {task}
            </text>
          </g>
        ))}
      </g>
    </g>
  );
}

export function SyncIllustration() {
  const [replay, setReplay] = useState(0);
  const id = useId();
  return (
    <div className={styles.stage}>
      <svg
        key={replay}
        aria-hidden="true"
        viewBox="0 0 600 294"
        width="100%"
        style={{ display: 'block' }}
        fontFamily="Inter, sans-serif"
      >
        <defs>
          <linearGradient id={id + 'sky'} x2="0" y2="1">
            <stop stopColor="#a5cde9" />
            <stop offset=".8" stopColor="#fff8e0" />
          </linearGradient>
          <linearGradient id={id + 'metal'} x2="0" y2="1">
            <stop stopColor="#e9edef" />
            <stop offset=".6" stopColor="#bcc4c7" />
            <stop offset="1" stopColor="#767f83" />
          </linearGradient>
          <clipPath id={id + 'screen'}>
            <rect width="110" height="217" rx="17" />
          </clipPath>
        </defs>
        <rect width="600" height="294" fill={`url(#${id}sky)`} />
        <g className={styles.clouds} fill="#fffdf6">
          <path
            opacity=".78"
            d="M-25 106V68Q-7 51 16 61C32 17 90 28 94 64Q117 55 129 77Q148 73 165 91Z"
          />
          <path
            opacity=".62"
            d="M405 121Q426 100 455 100Q458 78 489 82Q500 51 539 61Q572 15 616 52V125Z"
          />
          <path
            opacity=".6"
            d="M242 47Q256 37 271 39Q292 12 324 36Q342 32 361 44Z"
          />
        </g>
        <path
          fill="#8bb5b7"
          d="M0 167 55 137 76 142 113 127 151 160 416 178 481 145 503 151 565 120 600 133V294H0Z"
        />
        <path
          fill="#518883"
          d="M0 144Q67 160 145 196L405 217Q524 165 600 151V294H0Z"
        />
        <path
          fill="#90b47f"
          d="M0 195Q102 159 261 223Q415 251 600 176V294H0Z"
        />
        <path
          fill="#e4ce83"
          d="M0 192Q218 207 332 256Q465 218 600 218V294H0Z"
        />
        <path
          fill="#587c50"
          d="M0 222Q121 229 215 270Q465 289 600 233V294H0Z"
        />
        <g fill="#234f46">
          {[
            [-2, 98, 1.45],
            [21, 150, 1],
            [57, 174, 0.65],
            [550, 169, 0.72],
            [574, 109, 1.36],
            [596, 139, 1.2],
          ].map(([x, y, s]) => (
            <path
              key={x}
              transform={`translate(${x} ${y}) scale(${s})`}
              d="M0 0C-3 10 -10 36 -9 50C-15 66 -13 104 0 107C16 105 11 65 9 52Q9 29 0 0Z"
            />
          ))}
          <path d="M0 229Q83 231 173 294H0ZM600 215Q558 248 489 273L450 294H600Z" />
        </g>
        <g
          className={styles.birds}
          fill="none"
          stroke="#395754"
          strokeWidth="1.7"
          strokeLinecap="round"
        >
          <path d="M58 97q8 0 12 6 1-6 9-9m-1-12q5 0 8 3 3-5 8-5m-60 33q6-1 9 4 2-5 7-6" />
        </g>
        <ellipse
          cx="296"
          cy="265"
          rx="202"
          ry="10"
          fill="#19291f"
          opacity=".22"
        />
        <g className={styles.computer}>
          <g transform="translate(109 54)">
            <rect
              width="327"
              height="202"
              rx="13"
              stroke="#9aa19e"
              strokeWidth="2"
              fill="#15191b"
            />
            <rect x="7" y="7" width="313" height="188" rx="6" fill="white" />
            <path d="M13 7H94V195H13Q7 195 7 189V13Q7 7 13 7" fill="#f1f2ee" />
            {['#ff7868', '#f1c156', '#60be72'].map((fill, i) => (
              <circle key={fill} cx={17 + 9 * i} cy="17" r="3" fill={fill} />
            ))}
            <text
              x="16"
              y="41"
              fontSize="12"
              fontFamily="Georgia, serif"
              fontWeight="bold"
              fill="#202720"
            >
              Nota
            </text>
            <rect x="12" y="91" width="77" height="17" rx="4" fill="#d9e6dd" />
            {[
              'All notes',
              'Favorites',
              'Provence',
              'Reading list',
              'Journal',
            ].map((t, i) => (
              <g
                key={t}
                transform={`translate(17 ${54 + i * 20})`}
                fill={i === 2 ? '#225440' : '#59615c'}
              >
                <path
                  stroke="currentColor"
                  opacity=".55"
                  d="M0 0h6v8H0ZM1.5 3h3M1.5 5h3"
                  fill="none"
                  color="#566660"
                />
                <text
                  x="11"
                  y="7"
                  fontWeight={i === 2 ? 600 : 400}
                  fontSize="8"
                >
                  {t}
                </text>
              </g>
            ))}
            <g transform="translate(94 7)">
              <path
                stroke="#838984"
                d="m13 5-4 4 4 4m6-8 4 4-4 4"
                fill="none"
              />
              <text x="33" y="12" fontSize="8" fill="#656962">
                Trips  /  Provence
              </text>
              <g transform="translate(0 18)">
                <TripNote />
              </g>
            </g>
            <path
              d="M-23 201H350Q350 212 333 212H-6Q-23 212-23 201"
              fill={`url(#${id}metal)`}
            />
            <path d="M128 201h71q0 5-6 5h-59q-6 0-6-5" fill="#868e8b" />
          </g>
        </g>
        <g className={styles.phone}>
          <g transform="translate(389 38)">
            <rect
              x="-7"
              y="-7"
              width="124"
              height="231"
              rx="23"
              fill="#171919"
              stroke="#838784"
              strokeWidth="2"
            />
            <g clipPath={`url(#${id}screen)`}>
              <rect width="110" height="217" fill="#fff" />
              <rect x="38" y="5" width="34" height="9" rx="5" fill="#161817" />
              <text x="10" y="12" fontSize="7" fontWeight="600" fill="#171919">
                9:41
              </text>
              <rect x="88" y="8" width="10" height="4" rx="1" fill="#171919" />
              <g className={styles.arrive}>
                <path
                  d="m13 22-4 4 4 4"
                  fill="none"
                  stroke="#252826"
                  strokeWidth="1.5"
                />
                <text
                  x="86"
                  y="28"
                  fontWeight="bold"
                  fontSize="10"
                  fill="#252826"
                >
                  ···
                </text>
                <g transform="translate(0 36)">
                  <TripNote phone />
                </g>
              </g>
              <circle
                cx="14.5"
                cy="158.5"
                r="18"
                fill="#28755d"
                className={styles.ripple}
              />
              <rect x="36" y="210" width="38" height="3" rx="2" fill="#222" />
            </g>
          </g>
        </g>
        <g className={styles.flight}>
          <path
            d="M273 119Q349 9 444 109"
            stroke="#fff"
            strokeWidth="2.5"
            strokeDasharray="4 6"
            strokeLinecap="round"
            fill="none"
          />
          <g className={styles.plane}>
            <path
              d="M-20 -14 22 0 -20 14 -13 0Z"
              fill="#fff"
              stroke="#286650"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path d="M-13 0 22 0 -10 6 -20 14Z" fill="#85bcab" />
          </g>
        </g>
        <g className={styles.synced}>
          <rect x="259" y="230" width="95" height="30" rx="15" fill="#1c604d" />
          <path
            d="M273 245l4 4 7-8"
            fill="none"
            stroke="white"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
          />
          <text fill="white" fontWeight="600" fontSize="13" x="291" y="249.5">
            Synced
          </text>
        </g>
      </svg>
      <button
        className={styles.replay}
        type="button"
        aria-label="Replay sync animation"
        onClick={() => setReplay(n => n + 1)}
      >
        <ArrowCounterClockwiseIcon size={17} weight="bold" />
      </button>
    </div>
  );
}
