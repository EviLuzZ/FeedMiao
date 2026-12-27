import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DeleteAccountPage } from './components/DeleteAccountPage';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DeleteAccountPage />
  </StrictMode>
);
