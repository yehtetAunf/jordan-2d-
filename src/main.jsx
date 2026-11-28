
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './style.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

for (const type of ["copy", "contextmenu"]) { document.addEventListener(type, event => { if (!event.target.closest?.("input, textarea, [contenteditable=true]")) event.preventDefault(); }); }
