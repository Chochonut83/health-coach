import { createRoot } from 'react-dom/client';
import '@fontsource-variable/figtree';
import '@fontsource-variable/sofia-sans-extra-condensed';
import './desktop.css';
import Desktop from './Desktop.jsx';

createRoot(document.getElementById('root')).render(<Desktop />);
