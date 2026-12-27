import {createRoot} from 'react-dom/client';
import Page from './page';
import './globals.css';
import './wizard.css';
import './update.css';
import './extras.css';
import './explore.css';
import './charts.css';
import './cloud.css';

createRoot(document.getElementById('root')!).render(<Page/>);
