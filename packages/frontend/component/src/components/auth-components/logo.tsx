import type { SVGProps } from 'react';
import { forwardRef } from 'react';

export const NotaLogoIcon = forwardRef<SVGSVGElement, SVGProps<SVGSVGElement>>(
  function NotaLogoIcon(props, ref) {
    return (
      <svg
        ref={ref}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path d="M6.45 5.63C5.87 5.47 5.5 4.83 5.5 4.1C5.5 3.12 6.27 2.39 7.24 2.39C9.13 2.39 10.02 4.89 10.17 7.52C11.05 4.56 12.49 2.36 14.93 2.36C17.03 2.36 18.41 4.01 18.41 7.27C18.41 9.96 17.8 12.24 17.8 15.23C17.8 17.61 18.5 19.05 18.5 20.05C18.5 21 17.83 21.67 16.91 21.67C15.75 21.67 15.14 20.66 15.14 18.89C15.14 15.78 17.22 10.23 17.22 7.03C17.22 5.08 16.45 4.22 15.14 4.22C12.82 4.22 11.54 8.31 10.26 15.05H7.91C8.71 12.55 9.53 9.96 9.53 8.19C9.53 6.27 8.64 5.14 7.61 5.14C7.12 5.14 6.82 5.38 6.45 5.63Z" />
      </svg>
    );
  }
);
