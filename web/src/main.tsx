import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/noto-sans-kr/400.css';   // 본문
import '@fontsource/noto-sans-kr/500.css';
import '@fontsource/noto-sans-kr/700.css';   // 제목
import '@fontsource/ibm-plex-mono/400.css';  // 코드·수치
import '@fontsource/ibm-plex-mono/500.css';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
