import './lib/storageFallback';
import { createRoot } from 'react-dom/client';
import { AccountDeletionPage } from './components/AccountDeletionPage';
import './styles/account-deletion.css';

createRoot(document.getElementById('root')!).render(<AccountDeletionPage />);
