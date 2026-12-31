import { html } from 'lit';

export const GithubRepoTooltip = html`
  <svg
    width="170"
    height="68"
    viewBox="0 0 170 68"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <rect width="170" height="68" rx="2" fill="white" />
    <text x="10" y="18" fill="#8E8D91" font-family="Inter" font-size="10">
      Link to a GitHub repository.
    </text>
    <rect x="6.5" y="28.5" width="157" height="36" rx="3.5" stroke="#E3E2E4" />
    <text x="16" y="44" fill="#121212" font-family="Inter" font-size="9">
      madcodeorg/nota
    </text>
    <text x="16" y="56" fill="#8E8D91" font-family="Inter" font-size="8">
      Local-first notes and canvas
    </text>
    <path
      transform="translate(134 34) scale(0.025)"
      fill="#121212"
      d="M304 313C285 308 273 287 273 263C273 231 298 207 330 207C392 207 421 289 426 375C455 278 502 206 582 206C651 206 696 260 696 367C696 455 676 530 676 628C676 706 699 753 699 786C699 817 677 839 647 839C609 839 589 806 589 748C589 646 657 464 657 359C657 295 632 267 589 267C513 267 471 401 429 622H352C378 540 405 455 405 397C405 334 376 297 342 297C326 297 316 305 304 313Z"
    />
  </svg>
`;
