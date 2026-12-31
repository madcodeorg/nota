import { html } from 'lit';

export const EmbedIframeTooltip = html`
  <svg
    width="170"
    height="106"
    viewBox="0 0 170 106"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <rect width="170" height="106" rx="2" fill="white" />
    <text x="10" y="19" fill="#7A7A7A" font-family="Inter" font-size="10">
      Embed a web page.
    </text>
    <rect x="8.5" y="28.5" width="153" height="69" rx="4" stroke="#E6E6E6" />
    <text x="17" y="44" fill="#141414" font-family="Inter" font-size="9">
      https://thenota.app/
    </text>
    <path d="M9 52.5H161" stroke="#E6E6E6" />
    <rect x="16" y="59" width="138" height="32" rx="2" fill="#F8F6EF" />
    <text
      x="85"
      y="81"
      fill="#252821"
      font-family="Georgia, serif"
      font-size="18"
      text-anchor="middle"
    >
      Nota
    </text>
  </svg>
`;
