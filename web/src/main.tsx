import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/hanken-grotesk';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { TaskPage } from './TaskPage';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TaskPage />
  </StrictMode>,
);
