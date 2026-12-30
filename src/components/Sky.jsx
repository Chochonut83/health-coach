// Weather icons, shared by the phone's Home screen and the desktop dashboard.

const CLOUD = 'M14 30a8 8 0 0 1 .6-16A11 11 0 0 1 35.500 16.500 7 7 0 0 1 35 30Z';
const SKIES = {
  sun: <><circle cx="24" cy="24" r="8" /><path d="M24 7v4M24 37v4M7 24h4M37 24h4M12 12l3 3M33 33l3 3M12 36l3-3M33 15l3-3" /></>, moon: <path d="M34 29A13 13 0 1 1 20 12a11 11 0 0 0 14 17Z" />,
  part: <><path d="M31 11a7 7 0 0 1 9 9M34 5v2M44 14h-2M41 7l-2 2" /><g transform="translate(-2 6)"><path d={CLOUD} /></g></>, cloud: <g transform="translate(0 4)"><path d={CLOUD} /></g>,
  fog: <><path d={CLOUD} /><path d="M12 36h24M16 42h16" /></>, rain: <><path d={CLOUD} /><path d="M17 35l-2 5M25 35l-2 5M33 35l-2 5" /></>, snow: <><path d={CLOUD} /><path className="dots" d="M16 37v.1M24 36v.1M32 37v.1M20 42v.1M28 42v.1" /></>, storm: <><path d={CLOUD} /><path d="M25 33l-4 6h6l-4 6" /></>,
};
export const Sky = ({ name }) => <svg className="sky" viewBox="0 0 48 48" aria-hidden="true">{SKIES[name] || SKIES.cloud}</svg>;
