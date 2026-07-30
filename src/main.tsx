import { StrictMode } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import { AuthProvider } from './hooks/authContext';
import { LanguageProvider } from './lib/i18n';
import { ThemeProvider } from './stores/theme';
import { GameMusicProvider } from './components/GameMusicProvider';
import App from './App';
import './styles/global.css';
import './styles/tokens.css';
import './styles/game-theme.css';
import './styles/prototype-ui.css';
import './styles/chat-ui.css';
import './styles/atlas2.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <BrowserRouter basename="/sketchfy">
      <AuthProvider>
        <LanguageProvider>
          <GameMusicProvider>
            <ThemeProvider>
              <App />
            </ThemeProvider>
          </GameMusicProvider>
        </LanguageProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
