import onDark from '../assets/sogilitygo-dark.png';
import onLight from '../assets/sogilitygo-light.png';

export function SogilityGoLogo({
  background,
  width = 240,
}: {
  background: 'light' | 'dark';
  width?: number;
}) {
  return (
    <img
      src={background === 'dark' ? onDark : onLight}
      alt="SogilityGO"
      width={width}
      height={width / 6}
      style={{display: 'block', width, height: 'auto', maxWidth: '100%', minWidth: 0}}
    />
  );
}
