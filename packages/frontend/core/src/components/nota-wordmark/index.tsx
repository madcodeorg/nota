import wordmark from './nota-wordmark.png';
import * as styles from './style.css';

export const NotaWordmark = ({ width }: { width: number }) => (
  <img className={styles.wordmark} src={wordmark} alt="Nota" width={width} />
);
